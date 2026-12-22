// PROTOTYPE - NOT FOR PRODUCTION
// Comemoração em comandos de quem joga: os braços para o alto, ou um mortal parado, que são dois toques na tecla de
// pulo. Serve aos adversários e a quem venceu.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const CHEER = { from: 0.4, to: 2.6 };                                              // s
  const FLIP = { press: 0.4, release: 0.95, tap: [0.12, 0.2], landed: 0.3, last: 6 }; // s: segura, solta, toca no ar

  class Party {
    /** @param {'cheer'|'flip'} kind */
    constructor(kind) { Object.assign(this, { kind, t: 0, air: 0, up: false, over: false }); }

    /** @param {LUA.Astronaut} body @returns {object} o comando do corpo neste quadro */
    update(dt, body) {
      this.t += dt;
      return this.kind === 'flip' ? this.flip(dt, body.walker) : this.cheer(body);
    }

    cheer(body) {
      if (this.t > CHEER.from && !this.up) {
        this.up = true;
        body.cheer();
      }
      this.over = this.t > CHEER.to;
      return LUA.still;
    }

    flip(dt, { leapt, grounded }) {
      if (leapt && !grounded) this.air += dt;
      this.over = this.t > FLIP.last || this.air > FLIP.landed && grounded;
      const crouch = this.t > FLIP.press && this.t < FLIP.release, tap = this.air > FLIP.tap[0] && this.air < FLIP.tap[1];
      return { ...LUA.still, jump: crouch || tap };
    }
  }

  LUA.Party = Party;
})();
