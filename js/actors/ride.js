// PROTOTYPE - NOT FOR PRODUCTION
// O lugar de quem dirige o jipe: o pulo para o banco, o pulo para fora dele, e o tronco que joga com a arrancada, a freada,
// a curva e a ladeira. Diz onde o corpo está, no espaço do jipe; quem escreve a pose no esqueleto é astronaut-stunts.js.
//
// O manche fica entre os dois bancos, como no da Apollo: quem sobe pela direita dirige da direita.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { clamp } = M;
  const OFF = 0.75;                          // vezes o tempo de subir que se leva para descer
  const SPRING = { k: 60, c: 9.5 };          // o tronco é uma mola: passa um pouco do ponto e volta
  const GIVE = 0.045;                        // rad que ele deita por m/s² que o jipe puxa
  const UPRIGHT = 0.4;                       // parte da inclinação do jipe que ele desfaz, procurando o prumo
  // m e rad: o corpo de quem é jogado para fora, no instante em que sai do banco. Com o impulso de EJECT, em crew.js, ele
  // não toca em nada do jipe em nenhuma direção
  const THROWN = { up: 0.45, lean: 1.2 };
  const MOST = { ahead: 0.24, back: 0.1, side: 0.16 }; // rad: mais que isso a mão largaria o manche

  class Ride {
    /**
     * @param {{rover: LUA.Rover, body: LUA.RoverBody}} jeep
     * @param {{side: -1|1, from: {p: number[], q: number[]}}} o side: o banco · from: raiz do corpo de pé, no mundo
     */
    constructor(jeep, { side, from }) {
      const { rover } = jeep, back = Q.conj(rover.q);
      Object.assign(this, { jeep, side, lean: [0, 0], rate: [0, 0], vel: rover.vel });
      /** De pé ao lado, no espaço do jipe: de onde ele vem, ou para onde ele vai. */
      this.beside = { p: Q.rotate(back, V.sub(from.p, rover.p)), q: Q.mul(back, from.q) };
      /** 0: de pé ao lado · 1: sentado. */
      this.t = 0;
      this.leaving = false;
    }

    /** Sentado, com as mãos no manche. */
    get seated() { return this.t === 1; }
    /** Acabou de descer. */
    get off() { return this.leaving && this.t === 0; }
    /** Raiz do modelo no mundo: a do jipe. */
    get root() { return { p: this.jeep.rover.p, q: this.jeep.rover.q }; }
    /** Embaixo do banco, no mundo: é daqui que os outros medem a distância até ele. */
    get feet() { return this.jeep.rover.point([this.side * 0.42, 0, 0.1]); }

    /** Começa a descer para o lado `side`. */
    leave(side) {
      this.leaving = true;
      this.beside = { p: [side * LUA.RoverBody.DOOR[0], 0, LUA.RoverBody.DOOR[2]], q: Q.id() };
    }

    /** Onde os pés vão tocar o chão, no mundo. @returns {number[]} */
    landing() {
      const { rover } = this.jeep, p = rover.point(this.beside.p);
      return [p[0], rover.ground.height(p[0], p[2]), p[2]];
    }

    /** @param {number} dt @param {number} time s que se leva para subir */
    update(dt, time) {
      const { rover } = this.jeep, back = Q.conj(rover.q);
      this.t = clamp(this.t + (this.leaving ? -dt / (time * OFF) : dt / time), 0, 1);
      if (this.leaving) this.beside.p = Q.rotate(back, V.sub(this.landing(), rover.p));
      this.sway(dt, back);
    }

    /** Freando o corpo vai para a frente, na curva vai para fora, e na ladeira procura o prumo. */
    sway(dt, back) {
      const { rover } = this.jeep, up = Q.rotate(back, [0, 1, 0]);
      const felt = dt > 0 ? Q.rotate(back, V.mul(V.sub(rover.vel, this.vel), 1 / Math.max(dt, 1 / 240))) : [0, 0, 0];
      this.vel = rover.vel;
      const want = [clamp(felt[2] * GIVE - up[2] * UPRIGHT, -MOST.back, MOST.ahead), clamp(felt[0] * GIVE - up[0] * UPRIGHT, -MOST.side, MOST.side)];
      for (let left = Math.min(dt, 0.1); left > 1e-9; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.rate = this.rate.map((v, i) => v + (SPRING.k * (want[i] - this.lean[i]) - SPRING.c * v) * h);
        this.lean = this.lean.map((v, i) => v + this.rate[i] * h);
      }
      this.lean = [clamp(this.lean[0], -MOST.back, MOST.ahead), clamp(this.lean[1], -MOST.side, MOST.side)];
    }

    /** Raiz de um corpo solto com o quadril onde está o de quem dirige, e as pernas para a frente: é daqui que ele cai. */
    thrown() {
      const { rover } = this.jeep, { hip } = LUA.RoverBody.seat(this.side), { HIPS } = LUA.AstronautBody.SHAPE;
      const q = Q.mul(rover.q, Q.x(THROWN.lean));
      return { p: V.sub(rover.point([hip[0], hip[1] + THROWN.up, hip[2]]), Q.rotate(q, HIPS)), q };
    }
  }

  LUA.Ride = Ride;
})();
