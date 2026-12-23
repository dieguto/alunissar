// PROTOTYPE - NOT FOR PRODUCTION
// Sólido rígido que bate no chão e nas pedras: o corpo de quem cai (tumble.js) e o jipe (rover.js). A forma dele são
// esferas presas ao corpo. Cada contato troca impulsos (não puxa mola), com atrito de Coulomb, e as voltas repetidas
// sobre a lista de contatos chegam ao conjunto de impulsos que satisfaz todos. A massa é 1: impulso aqui é velocidade.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const V = LUA.v3, Q = LUA.quat, { clamp } = LUA.math;
  const ROUNDS = 5;   // voltas sobre os contatos a cada passo
  const SLOP = 0.012; // m que uma esfera pode afundar no pó
  const REACH = 0.03; // m acima do chão em que ainda vale medir a inclinação dele
  const DEEPEST = 0.2; // m: mais fundo que isso numa pedra é teletransporte, e sair de uma vez seria um coice
  const STILL = [0, 0, 0];

  class Rigid {
    static get SLOP() { return SLOP; }
    static get ROUNDS() { return ROUNDS; }

    /**
     * @param {{com: number[], q: number[], vel?: number[], spin?: number[], inertia: number[], bounce: number}} o
     * com: centro de massa no mundo · spin: rad/s no mundo · inertia: m², inércia dividida pela massa nos eixos do corpo
     * bounce: fração da velocidade de uma batida que volta
     */
    constructor({ com, q, vel = [0, 0, 0], spin = [0, 0, 0], inertia, bounce }) {
      Object.assign(this, { com: [...com], q: Q.norm(q), vel: [...vel], spin: [...spin], inertia, bounce });
    }

    get speed() { return V.len(this.vel); }

    /** Vetor do corpo no mundo. */
    dir(d) { return Q.rotate(this.q, d); }

    /** Aceleração angular de um torque dividido pela massa (inércia do corpo girada para o mundo). */
    turn(torque) {
      const t = Q.rotate(Q.conj(this.q), torque), i = this.inertia;
      return Q.rotate(this.q, [t[0] / i[0], t[1] / i[1], t[2] / i[2]]);
    }

    /** Velocidade de um ponto preso ao corpo. @param {number[]} arm do centro de massa até ele, no mundo */
    at(arm) { return V.add(this.vel, V.cross(this.spin, arm)); }

    /**
     * Uma direção `d` em que se empurra o corpo pelo ponto `arm`. A conta cara fica feita uma vez: lever é a alavanca, turn
     * o giro que cada unidade de impulso dá, mass a massa que se sente ali (dividida pela do corpo).
     */
    line(arm, d) {
      const lever = V.cross(arm, d), turn = this.turn(lever);
      return { d, lever, turn, mass: 1 / (1 + V.dot(turn, lever)) };
    }

    /** m/s do ponto da linha, ao longo dela. */
    along({ d, lever }) { return V.dot(this.vel, d) + V.dot(this.spin, lever); }

    /** Um impulso `j` (já dividido pela massa) ao longo da linha. */
    kick({ d, turn }, j) {
      for (let i = 0; i < 3; i++) {
        this.vel[i] += d[i] * j;
        this.spin[i] += turn[i] * j;
      }
    }

    /**
     * Esferas do corpo que encostam no chão ou numa pedra.
     * @param {Array<{arm: number[], r: number, part: string}>} balls arm: do centro de massa, no espaço do corpo
     * @param {{height: Function, normal: Function}} ground
     * @param {Array<{x, y, z, r, soft?: boolean, vel?: number[]}>} near vel: do que está andando, como o jipe
     */
    contacts(balls, ground, near) {
      const list = [];
      for (const b of balls) {
        const lever = this.dir(b.arm), c = V.add(this.com, lever);
        const y = ground.height(c[0], c[2]);
        if (c[1] - b.r < y + REACH) {
          const n = ground.normal(c[0], c[2], 0.2), deep = b.r - (c[1] - y) * n[1];
          if (deep > 0) list.push(this.contact(b, V.mad(lever, n, -b.r), n, deep, [c[0], y, c[2]]));
        }
        for (const o of near) {
          const d = V.sub(c, [o.x, o.y, o.z]), l = V.len(d), deep = b.r + o.r - l;
          if (o.soft || deep <= 0 || l < 1e-6) continue;
          const n = V.mul(d, 1 / l);
          list.push(this.contact(b, V.mad(lever, n, -b.r), n, Math.min(deep, DEEPEST), V.mad(c, n, -b.r), o));
        }
      }
      return list;
    }

    /**
     * Um contato pronto para resolver: uma linha na normal e duas no plano dela. O que conta é a velocidade de um em
     * relação ao outro: `aim` é a que cada linha deve ter no fim, com a do obstáculo já somada.
     */
    contact(ball, arm, n, deep, at, rock = null) {
      const base = rock && rock.vel || STILL, v = V.sub(this.at(arm), base), vn = V.dot(v, n);
      const side = V.reject(v, n), slip = V.len(side);
      const t = slip > 1e-4 ? V.mul(side, 1 / slip) : V.norm(V.cross(n, Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 0, 1]));
      const lines = [n, t, V.cross(n, t)].map(d => this.line(arm, d)), aim = lines.map(l => V.dot(base, l.d));
      if (vn < -0.4) aim[0] -= this.bounce * vn;
      return { part: ball.part, arm, n, deep, at, rock, speed: Math.max(0, -vn), lines, aim, push: [0, 0, 0] };
    }

    /** Impulsos acumulados: o normal só empurra, o de lado nunca passa de atrito × normal. */
    resolve(c, rub) {
      for (let k = 0; k < 3; k++) {
        const line = c.lines[k], before = c.push[k], next = before + (c.aim[k] - this.along(line)) * line.mass;
        c.push[k] = k ? clamp(next, -rub * c.push[0], rub * c.push[0]) : Math.max(0, next);
        this.kick(line, c.push[k] - before);
      }
    }

    /** Resolve todos juntos. @param {number} rub atrito */
    settle(contacts, rub) {
      for (let k = 0; k < ROUNDS; k++) for (const c of contacts) this.resolve(c, rub);
    }

    /** Anda dt segundos e sai de dentro do que estiver encostando, sem ganhar velocidade com isso. */
    advance(dt, contacts) {
      let out = [0, 0, 0];
      for (const c of contacts) {
        const d = c.deep - SLOP - V.dot(out, c.n);
        if (d > 0) out = V.mad(out, c.n, d * 0.35);
      }
      this.com = V.add(V.mad(this.com, this.vel, dt), out);
      this.q = Q.spin(this.q, this.spin, dt);
    }

    /**
     * Altura do centro de massa para um corpo com a rotação q só encostar no chão.
     * @returns {number}
     */
    static rest(balls, ground, x, z, q) {
      let y = -Infinity;
      for (const b of balls) {
        const a = Q.rotate(q, b.arm);
        y = Math.max(y, ground.height(x + a[0], z + a[2]) + b.r - SLOP - a[1]);
      }
      return y;
    }
  }

  LUA.Rigid = Rigid;
})();
