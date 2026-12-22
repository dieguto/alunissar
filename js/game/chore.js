// PROTOTYPE - NOT FOR PRODUCTION
// Um serviço com as mãos: fincar, arrancar ou pegar uma bandeira do chão. Quem vem correndo primeiro freia, chega ao
// ponto certo e vira para o mastro; só então o gesto começa. Vale para quem joga e para os adversários, que mandam no
// mesmo corpo com os mesmos comandos: ninguém escorrega até a bandeira nem fecha a mão no ar.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { clamp } = M;
  const STILL = { move: [0, 0], run: false, jump: false };
  const PATIENCE = 4;                                   // s até desistir de um lugar
  const READY = { off: 0.07, turn: 0.12, speed: 0.25 }; // m, rad e m/s que já servem para começar
  const GAIN = 2;                                       // 1/s: pressa com que fecha a distância que falta
  const LYING = { reach: 0.42, from: 0.45, to: 1.7 };   // m: mastro caído, distância do corpo e trecho que se pega

  class Chore {
    /**
     * @param {{actor: LUA.Astronaut|LUA.Robot, world: LUA.World, flag?: LUA.Flag, begin: () => void,
     * allowed?: () => string|null}} o
     *   flag: a bandeira a alcançar; sem ela, procura um lugar livre para fincar · begin: começa o gesto · allowed: o
     *   que mudou e impede o serviço, conferido até a hora de começar
     */
    constructor({ actor, world, flag = null, begin, allowed = () => null }) {
      Object.assign(this, { actor, world, flag, begin, allowed, left: PATIENCE, over: false, why: null });
    }

    /**
     * @param {number} dt
     * @returns {object|null} o comando do corpo neste quadro. null: acabou; `why` diz o que impediu, ou é null se o
     * gesto começou
     */
    update(dt) {
      this.left -= dt;
      const why = this.allowed();
      if (why) return this.end(why);
      const order = this.flag ? this.approach() : this.settle();
      if (order) return this.left > 0 ? order : this.end('far');
      return this.end(this.why);
    }

    end(why) {
      this.over = true;
      this.why = why;
      if (!why) this.begin();
      return null;
    }

    /** Para num lugar livre. Se o da frente estiver tomado, vira para o rumo livre mais perto. */
    settle() {
      const { actor: a, world, left } = this, w = a.walker;
      if (left > 0 && (!w.grounded || w.speed > READY.speed)) return STILL;
      this.why = world.deny(a);
      if (!this.why || left <= 0) return null;
      const face = world.clearing(a);
      return face === a.yaw ? null : { ...STILL, face };
    }

    /** Ponto do mastro em que as mãos vão fechar, e a que distância dele o corpo fica. */
    mark() {
      const { flag, actor: a } = this;
      if (!flag.fall) return { at: flag.foot, reach: a.reach };
      const along = Q.rotate(flag.q, [0, 1, 0]), s = V.dot(V.sub(a.pos, flag.foot), along);
      return { at: V.mad(flag.foot, along, clamp(s, LYING.from, LYING.to)), reach: LYING.reach };
    }

    approach() {
      const { actor: a } = this, w = a.walker, { at, reach } = this.mark();
      const dx = at[0] - a.pos[0], dz = at[2] - a.pos[2], far = Math.hypot(dx, dz) || 1e-6, off = far - reach;
      const yaw = Math.atan2(-dx, -dz), turn = Math.abs(M.angle(a.yaw, yaw));
      if (w.grounded && Math.abs(off) < READY.off && turn < READY.turn && w.speed < READY.speed) return null;
      const k = clamp(off * GAIN / w.spec.walk, -0.7, 1) / far;
      return { move: [dx * k, dz * k], run: false, jump: false, face: far < 1.6 ? yaw : undefined };
    }
  }

  LUA.Chore = Chore;
})();
