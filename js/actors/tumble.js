// PROTOTYPE - NOT FOR PRODUCTION
// Cair e levantar. Na queda o corpo vira um sólido rígido (rigid.js) com esferas nos pontos que batem primeiro: capacete,
// mochila, peito, quadril, joelhos e botas. Além do atrito há um freio de arado, porque o pó segura quem escorrega nele.
// Só física: a pose dos braços e das pernas fica em astronaut-stunts.js.
//
// Levantar é o contrário, e não é física, é gesto: rolar até ficar de bruços, empurrar o chão com as mãos e
// jogar o corpo para trás, em cima dos pés. Com 27 kg de peso, foi assim que os da Apollo se levantaram.
//
// Espaço do corpo igual ao do modelo: origem entre os pés, frente em -Z.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { Rigid } = LUA, { DEG, sat, lerp, smooth } = M;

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

  const STEP = 1 / 240;
  const BOUNCE = 0.18; // fração da velocidade que volta
  const CALM = { speed: 0.35, spin: 0.7, time: 0.22 }; // abaixo disso por `time` segundos, o corpo parou

  class Tumble extends Rigid {
    static get COM() { return COM; }
    static get BALLS() { return BALLS; }

    /**
     * @param {{ground: {height: Function, normal: Function}, solids?: Function, p: number[], q: number[], vel: number[],
     * spin?: number[]}} o p e q: raiz do corpo no mundo · vel: do centro de massa · spin: rad/s no mundo
     */
    constructor({ ground, solids = () => [], p, q, vel, spin = [0, 0, 0] }) {
      super({ com: V.add(p, Q.rotate(q, COM)), q, vel, spin, inertia: SPIN_MASS, bounce: BOUNCE });
      Object.assign(this, { ground, solids });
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

    update(dt, gravity) {
      this.hits = [];
      this.age += dt;
      this.left = Math.min(this.left + dt, 0.05);
      const near = this.solids(this.com[0], this.com[2], 1.4);
      for (; this.left >= STEP; this.left -= STEP) this.step(STEP, gravity, near);
      const calm = this.touching && this.speed < CALM.speed && V.len(this.spin) < CALM.spin;
      this.quiet = calm ? this.quiet + dt : 0;
    }

    step(dt, gravity, near) {
      this.vel[1] -= gravity * dt;
      const contacts = this.contacts(BALLS, this.ground, near);
      this.touching = contacts.length > 0;
      this.settle(contacts, LUA.tune.fall_rub);
      for (const c of contacts) if (c.speed > 0.6) this.hits.push({ pos: c.at, speed: c.speed, part: c.part });
      if (contacts.some(c => !c.rock)) this.plough(dt);
      this.brace(dt);
      this.advance(dt, contacts);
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
    static rest(ground, x, z, q) { return Rigid.rest(BALLS, ground, x, z, q); }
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
