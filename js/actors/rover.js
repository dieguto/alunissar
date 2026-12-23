// PROTOTYPE - NOT FOR PRODUCTION
// O jipe lunar, com as medidas do que a Apollo 15 levou: 2,3 m entre os eixos, 1,83 m de bitola, rodas de 41 cm de raio e
// as quatro esterçando, as de trás para o lado contrário. É um sólido rígido só (rigid.js), com quem dirige em cima,
// apoiado em quatro molas.
//
// Cada mola empurra o corpo para cima e diz com que força a roda aperta o chão; o pneu devolve no máximo atrito × aperto,
// somando o que segura de lado com o que empurra para a frente. A 1,62 m/s² esse aperto é pouco: a 11 m/s a curva mais
// fechada tem uns 47 m de raio e para parar são 23 m. Quem pede mais que isso escorrega, a roda escorregando agarra menos
// ainda, e o jipe derrapa. O freio de mão trava as rodas de trás, que gastam o atrito todo freando e soltam a traseira.
//
// Espaço do corpo: origem no chão, no meio das rodas; frente em -Z.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { Rigid } = LUA, { DEG, clamp, sat, lerp, smooth } = M;

  /** As medidas que o modelo e a física dividem (m). axle: do meio até cada eixo · half: do meio até cada roda */
  const SHAPE = { wheel: 0.41, wide: 0.23, axle: 1.15, half: 0.915, lift: 0.2, droop: 0.12, long: 1.6, tall: 1.05 };
  const COM = [0, 0.5, 0]; // baixo de propósito, por causa das baterias: mais alto, tombaria antes de derrapar
  const INERTIA = [0.85, 1.05, 0.4]; // m²: inércia dividida pela massa em X, Y e Z do corpo
  const BOUNCE = 0.12, SCRAPE = 0.45; // fração da velocidade que volta de uma batida e atrito da lataria
  const { wheel: R, axle: L, half: W } = SHAPE;
  const CORNERS = [[-W, R, -L], [W, R, -L], [-W, R, L], [W, R, L]];
  // onde a lataria encosta. As rodas entram com a mola no fim do curso: são o batente dela
  const BALLS = [
    ...CORNERS.map(([x, y, z]) => ({ at: [x, y + SHAPE.lift, z], r: R, part: 'wheel' })),
    ...[-0.55, 0, 0.55].map(x => ({ at: [x, 0.5, -1.42], r: 0.16, part: 'front' })),
    ...[-0.55, 0, 0.55].map(x => ({ at: [x, 0.5, 1.42], r: 0.16, part: 'back' })),
    { at: [0, 0.5, 0], r: 0.16, part: 'belly' }, { at: [0, 0.96, -0.6], r: 0.12, part: 'top' },
    { at: [-0.42, 1, 0.38], r: 0.15, part: 'top' }, { at: [0.42, 1, 0.38], r: 0.15, part: 'top' },
  ].map(b => ({ ...b, arm: V.sub(b.at, COM) }));

  const STEP = 1 / 120, GRIPS = 5; // s; voltas para as quatro rodas entrarem em acordo
  const UNDER = [-0.26, 0, 0.26].map(s => [s, Math.sqrt(R * R - s * s)]); // a sola da roda: m ao longo e raio ali
  const CLIMB = 0.45;    // m: pedra mais baixa que isso a roda sobe; mais alta, barra
  const LEVEL = 0.42;    // cosseno da inclinação a partir da qual as molas já não apontam para o chão
  const SLIP = [0.3, 2.5]; // m/s de escorregão em que o atrito começa e termina de cair
  const DEMAND = 1.3, LOOSE = 2.4; // vezes a curva que o atrito aguenta: até onde o volante deixa pedir, e com o freio de mão
  const QUICK = 2.6;     // rad/s com que as rodas viram
  const CASTER = 32 * DEG; // até onde as da frente acompanham uma derrapagem
  const COAST = 0.35;    // m/s² de quem tira o pé
  const CALM = { speed: 0.06, spin: 0.06, time: 0.5 };
  const HOLD = { gas: 0, steer: 0, brake: 1, hand: false };
  const TIPPED = Math.cos(65 * DEG); // deitado: ninguém fica no banco

  class Rover extends Rigid {
    static get SHAPE() { return SHAPE; }
    static get BALLS() { return BALLS; }
    /** Ninguém nos pedais: freio puxado. */
    static get HOLD() { return HOLD; }

    /** @param {{ground: {height: Function, normal: Function}, solids?: (x: number, z: number, r: number) => object[]}} o */
    constructor({ ground, solids = () => [] }) {
      super({ com: COM, q: Q.id(), inertia: INERTIA, bounce: BOUNCE });
      Object.assign(this, { ground, solids, rocks: [], steps: [] });
      /** Para o modelo: esterço, giro e curso da mola de cada roda; push e slip: aperto (m/s) e escorregão (m/s) no passo. */
      this.wheels = CORNERS.map(at => ({
        at, front: at[2] < 0, steer: 0, turn: 0, rate: 0, travel: 0, push: 0, slip: 0, foot: [...at], n: [0, 1, 0],
      }));
      /** Volante: rad na linha do meio, para a direita > 0. */
      this.steer = 0;
      /** Quanto as rodas da frente viram sozinhas para o rumo de quem derrapa. */
      this.caster = 0;
      /** Freio de mão puxado: as rodas de trás não giram. */
      this.hand = false;
      this.quiet = 0;
      /** Parado e sem ninguém: não gasta conta. */
      this.asleep = false;
      /** Batidas deste quadro: { pos, speed, part, rock }. */
      this.hits = [];
      /** Desvirando: { from, to, at, t, time } ou null. */
      this.righting = null;
    }

    // ---- onde está
    /** A origem do corpo, no chão entre as rodas. */
    get p() { return V.sub(this.com, this.dir(COM)); }
    get up() { return this.dir([0, 1, 0]); }
    get ahead() { return this.dir([0, 0, -1]); }
    get yaw() {
      const f = this.ahead;
      return Math.atan2(-f[0], -f[2]);
    }

    /** m/s para a frente do corpo. */
    get pace() { return V.dot(this.vel, this.ahead); }
    /** Quantas rodas tocam o chão. */
    get down() { return this.wheels.filter(w => w.push > 0).length; }
    get tipped() { return this.up[1] < TIPPED; }
    /** A derrapagem: de para onde ele vai até para onde ele aponta, em rad. Some quando ele vai devagar ou de ré. */
    get drift() {
      const [x, , z] = this.vel, off = M.angle(Math.atan2(-x, -z), this.yaw);
      return off * smooth(1, 3, Math.hypot(x, z)) * smooth(-0.1, 0.3, Math.cos(off));
    }

    /** Ponto do corpo no mundo. */
    point(at) { return V.add(this.com, this.dir(V.sub(at, COM))); }
    /** Velocidade de um ponto do corpo. */
    speedAt(at) { return this.at(this.dir(V.sub(at, COM))); }

    /** Estacionado em (x, z), assentado nas quatro molas. */
    place(x, z, yaw) {
      Object.assign(this, { vel: [0, 0, 0], spin: [0, 0, 0], steer: 0, caster: 0, righting: null, asleep: false });
      this.q = this.flat(x, z, yaw);
      this.com = [x, Rigid.rest(BALLS, this.ground, x, z, this.q) + SHAPE.lift, z];
      for (let i = 0; i < 90; i++) this.update(1 / 60, HOLD, LUA.tune.gravity);
      this.asleep = true;
      this.hits = [];
      return this;
    }

    /** Rotação de quem está de pé neste chão, virado para `yaw`. */
    flat(x, z, yaw) { return Q.mul(Q.between([0, 1, 0], this.ground.normal(x, z, L)), Q.y(yaw)); }

    // ---- quadro a quadro
    /**
     * @param {number} dt
     * @param {{gas: number, steer: number, brake: number, hand: boolean}} order gas: de -1 (ré) a 1 · steer: direita > 0
     * · brake: de 0 a 1 · hand: freio de mão
     */
    update(dt, order, gravity) {
      this.hits = [];
      if (this.asleep && order === HOLD) return;
      this.asleep = false;
      if (this.righting) {
        this.lever(dt);
        return;
      }
      this.look();
      const n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / STEP - 1e-9)), h = Math.min(dt, 0.1) / n;
      for (let i = 0; i < n; i++) this.step(h, order, gravity);
      for (const w of this.wheels) w.turn = M.mod(w.turn + w.rate * dt, M.TAU);
      const calm = V.len(this.vel) < CALM.speed && V.len(this.spin) < CALM.spin;
      this.quiet = calm ? this.quiet + dt : 0;
      if (this.quiet > CALM.time && order === HOLD) this.rest();
    }

    rest() {
      this.asleep = true;
      this.vel = [0, 0, 0];
      this.spin = [0, 0, 0];
      for (const w of this.wheels) w.rate = 0;
    }

    /** Uma pedra baixa, que a roda sobe? */
    climbs(o) { return o.y + o.r - this.ground.height(o.x, o.z) < CLIMB; }

    /** Separa o que está em volta: pedra que a roda sobe e pedra que barra. */
    look() {
      const near = this.solids(this.com[0], this.com[2], 2.6).filter(o => !o.soft);
      this.steps = near.filter(o => this.climbs(o));
      this.rocks = near.filter(o => !this.climbs(o));
    }

    step(dt, order, gravity) {
      this.vel[1] -= gravity * dt;
      this.hand = order.hand;
      this.wheel(dt, order, gravity);
      const { up } = this, pedals = this.pedals(order, dt);
      for (const w of this.wheels) this.press(w, up, gravity, dt);
      const down = this.wheels.filter(w => w.push > 0);
      for (let k = 0; k < GRIPS; k++) for (const w of down) this.grip(w, pedals);
      for (const w of this.wheels) this.roll(w, pedals, dt);
      const contacts = this.contacts(BALLS, this.ground, this.rocks);
      this.settle(contacts, SCRAPE);
      for (const c of contacts) if (c.speed > 0.8) this.hits.push({ pos: c.at, speed: c.speed, part: c.part, rock: c.rock });
      if (!down.length && !contacts.length) this.trim(dt, up);
      this.advance(dt, contacts);
    }

    // ---- volante e pedais
    /** Quanto as rodas podem virar agora: a curva que o atrito aguenta nesta velocidade, e um pouco mais. */
    lock(gravity) {
      const T = LUA.tune, v = Math.abs(this.pace);
      const curve = L * T.jeep_grip * gravity * (this.hand ? LOOSE : DEMAND) / Math.max(v * v, 1e-3);
      return Math.min(T.jeep_steer * DEG, Math.atan(curve));
    }

    /**
     * As rodas viram para o pedido. A de dentro da curva vira mais: todas giram em volta do mesmo ponto. Derrapando, as
     * da frente ainda apontam para onde o jipe vai de verdade, como as de qualquer carro quando se solta o volante: é isso
     * que traz a traseira de volta. Com o freio de mão ela sai o quanto quiser.
     */
    wheel(dt, { steer }, gravity) {
      const { drift } = this, wide = this.hand ? 0 : sat(-Math.sign(steer) * drift / (LUA.tune.jeep_drift * DEG));
      this.steer = M.toward(this.steer, clamp(steer, -1, 1) * this.lock(gravity) * (1 - wide), QUICK * dt);
      this.caster = M.damp(this.caster, clamp(drift, -CASTER, CASTER), 10, dt);
      const curve = Math.tan(this.steer) / L;
      for (const w of this.wheels) {
        const turn = Math.atan(L * curve / (1 - w.at[0] * curve));
        w.steer = w.front ? turn + this.caster : -turn;
      }
    }

    /** O que os pés pedem a cada roda neste passo, em m/s: drive empurra, stop é o máximo que o freio tira. */
    pedals({ gas, brake }, dt) {
      const T = LUA.tune, v = this.pace;
      const against = gas * v < 0 && Math.abs(v) > 0.3; // pedir o contrário de para onde vai é frear
      const top = gas < 0 ? T.jeep_back : T.jeep_top, left = sat((top - Math.abs(v)) / (top * 0.15));
      const drive = against ? 0 : T.jeep_accel * gas * left, coast = gas && !against ? 0 : COAST;
      const stop = Math.max(coast, T.jeep_brake * Math.max(brake, against ? Math.abs(gas) : 0));
      return { drive: drive * dt / 4, stop: stop * dt / 4, braking: stop > COAST || !drive };
    }

    // ---- roda no chão
    /** Altura do chão contando as pedras que a roda sobe. */
    floor(x, z) {
      let y = this.ground.height(x, z);
      for (const o of this.steps) {
        const d = (x - o.x) ** 2 + (z - o.z) ** 2;
        if (d < o.r * o.r) y = Math.max(y, o.y + Math.sqrt(o.r * o.r - d));
      }
      return y;
    }

    /** Para que lado o chão empurra a roda. Degrau não vira parede. */
    slope(x, z) {
      if (!this.steps.length) return this.ground.normal(x, z, 0.2);
      const s = 0.2, dx = (this.floor(x + s, z) - this.floor(x - s, z)) / (2 * s);
      const dz = (this.floor(x, z + s) - this.floor(x, z - s)) / (2 * s), steep = Math.max(1, Math.hypot(dx, dz));
      return V.norm([-dx / steep, 1, -dz / steep]);
    }

    /** A mola: mede quanto o chão a encolhe, empurra o corpo e guarda o aperto da roda. */
    press(w, up, gravity, dt) {
      const T = LUA.tune, stiff = T.jeep_spring * T.jeep_spring, sag = gravity / stiff;
      const lever = this.dir(V.sub(w.at, COM)), hub = V.add(this.com, lever), f = this.dir(Q.rotate(Q.y(-w.steer), [0, 0, -1]));
      const l = Math.hypot(f[0], f[2]) || 1;
      w.push = 0;
      w.grip = [0, 0];
      let y = -Infinity;
      for (const [s, r] of UNDER) y = Math.max(y, this.floor(hub[0] + f[0] / l * s, hub[2] + f[2] / l * s) + r);
      const squeeze = (y - hub[1]) / Math.max(up[1], 0.3); // m além do repouso
      w.travel = clamp(squeeze, -SHAPE.droop, SHAPE.lift);
      if (squeeze + sag <= 0 || up[1] < LEVEL) {
        if (up[1] < LEVEL) w.travel = -SHAPE.droop;
        return;
      }
      w.n = this.slope(hub[0], hub[2]);
      const arm = V.mad(V.mad(lever, up, w.travel), w.n, -R), rise = this.line(arm, w.n), damper = 2 * T.jeep_damp * T.jeep_spring;
      const force = (stiff * Math.min(squeeze + sag, SHAPE.lift + sag) - damper * this.along(rise)) / 4;
      w.foot = V.add(this.com, arm);
      if (force <= 0) return;
      w.push = force * dt;
      this.kick(rise, w.push);
      const ahead = V.norm(V.reject(f, w.n));
      w.ahead = this.line(arm, ahead);
      w.side = this.line(arm, V.cross(ahead, w.n));
      w.slip = Math.hypot(this.along(w.side), this.locked(w) ? this.along(w.ahead) : 0);
      w.limit = w.push * T.jeep_grip * (w.front ? 1 : T.jeep_tail) * lerp(1, T.jeep_slide, smooth(...SLIP, w.slip));
    }

    locked(w) { return this.hand && !w.front; }

    /** O pneu: segura de lado, empurra ou freia, e as duas coisas juntas não passam do atrito. */
    grip(w, { drive, stop, braking }) {
      const { ahead, side, grip: [a, b] } = w, still = a - this.along(ahead) * ahead.mass; // o que pararia a roda
      let lon = this.locked(w) ? still : braking ? clamp(still, -stop, stop) : drive, lat = b - this.along(side) * side.mass;
      const all = Math.hypot(lon, lat);
      if (all > w.limit) {
        lon *= w.limit / all;
        lat *= w.limit / all;
      }
      w.grip = [lon, lat];
      this.kick(ahead, lon - a);
      this.kick(side, lat - b);
    }

    /** O giro da roda, para o olho, o pó e o motor: rolando ela acompanha o chão, solta ela obedece ao motor. */
    roll(w, { drive }, dt) {
      if (this.locked(w)) w.rate = M.damp(w.rate, 0, 40, dt);
      else if (w.push > 0) w.rate = M.damp(w.rate, this.along(w.ahead) / R, 40, dt);
      else if (drive) w.rate = M.damp(w.rate, Math.sign(drive) * LUA.tune.jeep_top * 1.2 / R, 2, dt);
    }

    // ---- no ar e de rodas para cima
    /** No ar, quem dirige joga o corpo e ele chega de rodas para baixo. É uma ajuda, não é física. */
    trim(dt, up) {
      const n = this.ground.normal(this.com[0], this.com[2], 1.5);
      this.spin = V.mad(V.mul(this.spin, Math.exp(-LUA.tune.jeep_trim * dt)), V.cross(up, n), LUA.tune.jeep_trim * dt);
    }

    /** Começa a desvirar: roda em volta de si até ficar de pé, sem entrar no chão. @param {number} time s */
    right(time) {
      if (this.righting) return;
      const [x, , z] = this.com;
      this.righting = { from: this.q, to: this.flat(x, z, this.yaw), high: this.com[1], t: 0, time };
      this.vel = [0, 0, 0];
      this.spin = [0, 0, 0];
      this.asleep = false;
    }

    lever(dt) {
      const r = this.righting, [x, , z] = this.com;
      r.t = Math.min(1, r.t + dt / r.time);
      this.q = Q.slerp(r.from, r.to, smooth(0, 1, r.t));
      const low = Rigid.rest(BALLS, this.ground, x, z, this.q) + SHAPE.lift * smooth(0.6, 1, r.t);
      this.com = [x, Math.max(low, lerp(r.high, low, smooth(0, 0.3, r.t))), z];
      for (const w of this.wheels) w.travel = M.damp(w.travel, r.t > 0.7 ? 0 : -SHAPE.droop, 8, dt);
      if (r.t === 1) this.righting = null;
    }
  }

  LUA.Rover = Rover;
})();
