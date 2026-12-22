// PROTOTYPE - NOT FOR PRODUCTION
// Cair e levantar. Na queda o corpo vira um sólido rígido com esferas nos pontos que batem primeiro: capacete,
// mochila, peito, quadril, joelhos e botas. Cada contato troca impulsos com o chão (não puxa mola), com
// atrito de Coulomb e um freio de arado, porque o pó segura quem escorrega nele. Só física: a pose dos braços
// e das pernas fica em astronaut-stunts.js.
//
// Levantar é o contrário, e não é física, é gesto: rolar até ficar de bruços, empurrar o chão com as mãos e
// jogar o corpo para trás, em cima dos pés. Com 27 kg de peso, foi assim que os da Apollo se levantaram.
//
// Espaço do corpo igual ao do modelo: origem entre os pés, frente em -Z.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { DEG, clamp, sat, lerp, smooth } = M;

  const COM = [0, 0.97, 0.04]; // centro de massa: a mochila puxa um pouco para trás
  const SPIN_MASS = [0.19, 0.045, 0.17]; // m²: inércia dividida pela massa em X, Y e Z do corpo
  // onde o traje encosta: ponto no corpo e raio (m)
  const BALLS = [
    { at: [0, 1.7, 0], r: 0.195, part: 'head' },
    { at: [-0.15, 1.6, 0.27], r: 0.1, part: 'pack' }, { at: [0.15, 1.6, 0.27], r: 0.1, part: 'pack' },
    { at: [-0.14, 1.02, 0.3], r: 0.105, part: 'pack' }, { at: [0.14, 1.02, 0.3], r: 0.105, part: 'pack' },
    { at: [-0.1, 1.2, -0.11], r: 0.155, part: 'chest' }, { at: [0.1, 1.2, -0.11], r: 0.155, part: 'chest' },
    { at: [-0.27, 1.38, 0], r: 0.11, part: 'arm' }, { at: [0.27, 1.38, 0], r: 0.11, part: 'arm' },
    { at: [-0.08, 0.93, 0], r: 0.16, part: 'hips' }, { at: [0.08, 0.93, 0], r: 0.16, part: 'hips' },
    { at: [-0.14, 0.5, -0.04], r: 0.11, part: 'leg' }, { at: [0.14, 0.5, -0.04], r: 0.11, part: 'leg' },
    { at: [-0.14, 0.12, 0], r: 0.1, part: 'leg' }, { at: [0.14, 0.12, 0], r: 0.1, part: 'leg' },
  ].map(b => ({ ...b, arm: V.sub(b.at, COM) }));

  const STEP = 1 / 240, ROUNDS = 5;
  const BOUNCE = 0.18, SLOP = 0.012; // fração da velocidade que volta; m que uma esfera pode afundar no pó
  const CALM = { speed: 0.35, spin: 0.7, time: 0.22 }; // abaixo disso por `time` segundos, o corpo parou

  class Tumble {
    static get COM() { return COM; }
    static get BALLS() { return BALLS; }

    /**
     * @param {{ground: {height: Function, normal: Function}, solids?: Function, p: number[], q: number[], vel: number[],
     * spin?: number[]}} o p e q: raiz do corpo no mundo · vel: do centro de massa · spin: rad/s no mundo
     */
    constructor({ ground, solids = () => [], p, q, vel, spin = [0, 0, 0] }) {
      Object.assign(this, { ground, solids, q: Q.norm(q), vel: [...vel], spin: [...spin] });
      this.com = V.add(p, Q.rotate(q, COM));
      this.age = 0;
      this.quiet = 0;
      this.left = 0;
      /** Batidas deste quadro, para poeira e som: { pos, speed, part }. */
      this.hits = [];
      this.touching = false;
    }

    /** Raiz do corpo (entre os pés). */
    get p() { return V.sub(this.com, Q.rotate(this.q, COM)); }
    get still() { return this.quiet > CALM.time; }
    /** Já dá para se levantar: encostado no chão e quase parado, ou preso há tempo demais. */
    get settled() { return this.touching && this.speed < 0.9 && V.len(this.spin) < 1.5 || this.age > 7; }
    get speed() { return V.len(this.vel); }
    /** Vetor do corpo no mundo. */
    dir(d) { return Q.rotate(this.q, d); }

    update(dt, gravity) {
      this.hits = [];
      this.age += dt;
      this.left = Math.min(this.left + dt, 0.05);
      const near = this.solids(this.com[0], this.com[2], 1.4);
      for (; this.left >= STEP; this.left -= STEP) this.step(STEP, gravity, near);
      const calm = this.touching && this.speed < CALM.speed && V.len(this.spin) < CALM.spin;
      this.quiet = calm ? this.quiet + dt : 0;
    }

    /** Aceleração angular de um torque dividido pela massa (inércia do corpo girada para o mundo). */
    turn(torque) {
      const t = Q.rotate(Q.conj(this.q), torque);
      return Q.rotate(this.q, [t[0] / SPIN_MASS[0], t[1] / SPIN_MASS[1], t[2] / SPIN_MASS[2]]);
    }

    step(dt, gravity, near) {
      this.vel[1] -= gravity * dt;
      const contacts = this.contacts(near);
      this.touching = contacts.length > 0;
      for (let k = 0; k < ROUNDS; k++) for (const c of contacts) this.resolve(c, dt);
      for (const c of contacts) if (c.speed > 0.6) this.hits.push({ pos: c.at, speed: c.speed, part: c.part });
      if (contacts.length) this.plough(dt);
      this.brace(dt);
      // tira o corpo de dentro do chão sem lhe dar velocidade
      let out = [0, 0, 0];
      for (const c of contacts) {
        const d = c.deep - SLOP - V.dot(out, c.n);
        if (d > 0) out = V.mad(out, c.n, d * 0.35);
      }
      this.com = V.add(V.mad(this.com, this.vel, dt), out);
      const w = V.len(this.spin);
      if (w > 1e-6) this.q = Q.norm(Q.mul(Q.axis(V.mul(this.spin, 1 / w), w * dt), this.q));
    }

    /** Esferas do corpo que encostam no chão ou numa pedra. */
    contacts(near) {
      const list = [];
      const add = (b, arm, n, deep, p) => {
        const vn = V.dot(this.at(arm), n);
        const side = V.reject(this.at(arm), n), slip = V.len(side);
        const t = slip > 1e-4 ? V.mul(side, 1 / slip) : V.norm(V.cross(n, Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 0, 1]));
        const u = V.cross(n, t);
        list.push({
          part: b.part, arm, n, deep, at: p, speed: Math.max(0, -vn),
          want: vn < -0.4 ? -BOUNCE * vn : 0,
          axes: [n, t, u].map(d => ({ d, mass: this.stiff(arm, d) })),
          push: [0, 0, 0],
        });
      };
      for (const b of BALLS) {
        const lever = this.dir(b.arm), c = V.add(this.com, lever);
        const y = this.ground.height(c[0], c[2]);
        if (c[1] - b.r < y + 0.03) {
          const n = this.ground.normal(c[0], c[2], 0.2), deep = b.r - (c[1] - y) * n[1];
          if (deep > 0) add(b, V.mad(lever, n, -b.r), n, deep, [c[0], y, c[2]]);
        }
        for (const o of near) {
          const d = V.sub(c, [o.x, o.y, o.z]), l = V.len(d), deep = b.r + o.r - l;
          if (o.soft || deep <= 0 || l < 1e-6) continue;
          const n = V.mul(d, 1 / l);
          add(b, V.mad(lever, n, -b.r), n, Math.min(deep, 0.2), V.mad(c, n, -b.r));
        }
      }
      return list;
    }

    /** Velocidade de um ponto preso ao corpo. */
    at(arm) { return V.add(this.vel, V.cross(this.spin, arm)); }
    /** Massa que se sente ao empurrar o corpo por `arm` na direção `d`, dividida pela massa. */
    stiff(arm, d) { return 1 / (1 + V.dot(V.cross(this.turn(V.cross(arm, d)), arm), d)); }

    /** Impulsos acumulados: o normal só empurra, o de lado nunca passa de atrito × normal. */
    resolve(c) {
      const rub = LUA.tune.fall_rub;
      for (let k = 0; k < 3; k++) {
        const { d, mass } = c.axes[k];
        const speed = V.dot(this.at(c.arm), d);
        const before = c.push[k];
        const next = before + ((k ? 0 : c.want) - speed) * mass;
        c.push[k] = k ? clamp(next, -rub * c.push[0], rub * c.push[0]) : Math.max(0, next);
        const j = V.mul(d, c.push[k] - before);
        this.vel = V.add(this.vel, j);
        this.spin = V.add(this.spin, this.turn(V.cross(c.arm, j)));
      }
    }

    /** O pó cede e segura quem desliza. */
    plough(dt) {
      const k = Math.exp(-LUA.tune.fall_drag * dt);
      this.vel[0] *= k;
      this.vel[2] *= k;
    }

    /** Perto do chão os braços e as pernas se abrem e param de rolar o corpo, mesmo entre dois quiques. */
    brace(dt) {
      const high = this.com[1] - this.ground.height(this.com[0], this.com[2]);
      const near = 1 - smooth(0.4, 1, high);
      if (near > 0) this.spin = V.mul(this.spin, Math.exp(-LUA.tune.fall_brace * near * dt));
    }

    /**
     * Altura do centro de massa para o corpo, com a rotação q, só encostar no chão.
     * @returns {number}
     */
    static rest(ground, x, z, q) {
      let y = -Infinity;
      for (const b of BALLS) {
        const a = Q.rotate(q, b.arm);
        y = Math.max(y, ground.height(x + a[0], z + a[2]) + b.r - SLOP - a[1]);
      }
      return y;
    }
  }

  // ---- levantar ------------------------------------------------------------------------------------------------
  const ROLL = 0.36, PUSH = 0.64; // partes do tempo: rolar meia volta de lado, empurrar e ficar de pé
  const PRONE = 0.86; // m entre os pés e o quadril de quem está de bruços

  class Rise {
    /** @param {{tumble: Tumble, ground: {height: Function, normal: Function}, time: number}} o time: s, vindo de costas */
    constructor({ tumble, ground, time }) {
      this.ground = ground;
      const q0 = tumble.q, up = Q.rotate(q0, [0, 1, 0]), front = Q.rotate(q0, [0, 0, -1]);
      // de bruços a cabeça aponta para onde ele vai olhar de pé; se caiu quase em pé, vale a frente
      const lying = Math.hypot(up[0], up[2]) > 0.35;
      const d = lying ? up : front;
      /** Direção do corpo depois de levantar. */
      this.yaw = Math.atan2(-d[0], -d[2]);
      this.com = tumble.com;
      const n = ground.normal(this.com[0], this.com[2], 0.5);
      this.prone = Q.mul(Q.between([0, 1, 0], n), Q.mul(Q.y(this.yaw), Q.x(-90 * DEG)));
      // rotação que falta, separada em rolar em volta do próprio corpo e o resto
      const rel = Q.mul(Q.conj(this.prone), q0);
      const roll = Q.norm([0, rel[1], 0, rel[3]]);
      this.roll = M.angle(0, 2 * Math.atan2(roll[1], roll[3]));
      this.swing = Q.mul(rel, Q.conj(roll));
      this.side = Q.rotate(Q.y(this.yaw), [1, 0, 0]);
      const rest = 2 * Math.acos(Math.min(1, Math.abs(this.swing[3]))), turn = Math.max(Math.abs(this.roll), rest);
      this.rollTime = time * ROLL * Math.min(1, turn / Math.PI + (lying ? 0.15 : 0.5));
      this.pushTime = time * PUSH;
      this.t = 0;
      const ahead = Q.rotate(Q.y(this.yaw), [0, 0, -1]);
      this.drift = V.mul(this.side, 0.16 * this.roll);
      const hips = V.add(this.com, this.drift);
      /** Entre os pés, onde o corpo vai ficar de pé. */
      this.feet = V.mad(hips, ahead, -PRONE);
      this.feet[1] = ground.height(this.feet[0], this.feet[2]);
    }

    /** Quem tem pressa levanta mais depressa. @param {number} s segundos ganhos */
    hurry(s) { this.t += s; }

    update(dt) { this.t += dt; }
    get done() { return this.t >= this.rollTime + this.pushTime; }
    /** Ainda rolando no chão. */
    get rolling() { return this.t < this.rollTime; }
    /** Avanço de cada parte, de 0 a 1. */
    get rolled() { return this.rollTime ? sat(this.t / this.rollTime) : 1; }
    get pushed() { return sat((this.t - this.rollTime) / this.pushTime); }

    /** Raiz do corpo enquanto rola. @returns {{p: number[], q: number[]}} */
    root() {
      const k = smooth(0, 1, this.rolled);
      const q = Q.chain(this.prone, Q.slerp(this.swing, Q.id(), smooth(0, 0.7, this.rolled)), Q.y(this.roll * (1 - k)));
      const at = V.mad(this.com, this.drift, k), low = Tumble.rest(this.ground, at[0], at[2], q);
      // quem ainda estava um pouco no ar desce até encostar
      const y = lerp(Math.max(this.com[1], low), low, smooth(0, 0.35, this.rolled));
      return { p: V.sub([at[0], y, at[2]], Q.rotate(q, COM)), q };
    }
  }

  LUA.Tumble = Tumble;
  LUA.Rise = Rise;
})();
