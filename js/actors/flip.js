// PROTOTYPE - NOT FOR PRODUCTION
// O mortal. Fora do chão ninguém ganha nem perde giro: o momento angular é o da saída e fica constante até o
// toque. O que muda é o tamanho do corpo. Encolhido, a inércia cai para menos de um terço e o mesmo giro roda
// três vezes mais rápido; aberto, quase para. É assim que um ginasta acerta a chegada, e é só isso que se
// controla aqui: a hora de encolher e a hora de abrir.
//
// Toque: o corpo se dosa sozinho para fechar uma volta em pé. Tecla segurada: bola fechada até soltar; quem
// solta na hora certa fecha duas voltas, quem não solta chega de costas.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { TAU, DEG, clamp, sat } = M;
  const SPIN = [0.9, 2.6]; // rad/s: menor e maior giro que a saída consegue dar ao corpo aberto
  const CURL = 0.32; // s para encolher ou abrir de uma vez
  const TAP = 0.24; // s: apertar por menos que isso é um toque
  const COAST = 0.34; // fração final do voo que se passa de corpo aberto

  class Flip {
    /** Dá tempo de fechar uma volta? @param {number} left segundos até o chão */
    static fits(left) { return left > 0.85; }

    /**
     * @param {{side: number[], back: boolean, left: number}} o
     *   side: direita do corpo no mundo, o eixo do giro · back: para trás · left: segundos até o chão
     */
    constructor({ side, back, left }) {
      this.axis = V.mul(side, back ? 1 : -1);
      this.back = back;
      this.open = clamp(LUA.tune.flip_spin * TAU / left, SPIN[0], SPIN[1]);
      this.angle = 0;
      this.rate = this.open;
      this.tuck = 0;
      this.age = 0;
      this.goal = 1;
      this.coast = left * COAST;
      this.manual = false;
    }

    /** Quantas vezes mais rápido o corpo roda com `k` de encolhimento (0 aberto, 1 fechado). */
    static gain(k) { return 1 / (1 - k * (1 - 1 / LUA.tune.flip_tuck)); }

    /** @param {number} dt @param {boolean} held tecla apertada @param {number} left segundos até o chão */
    update(dt, held, left) {
      this.age += dt;
      const ball = held && this.age > TAP;
      if (this.manual && !ball) this.aim(left);
      this.manual = ball;
      this.tuck = M.toward(this.tuck, ball ? 1 : this.dose(left), dt / CURL);
      this.rate = this.open * Flip.gain(this.tuck);
      this.angle += this.rate * dt;
    }

    /** Escolhe em quantas voltas dá para chegar em pé: a que pede menos milagre, e no empate a mais cedo. */
    aim(left) {
      const slow = this.open * left, fast = this.open * Flip.gain(1) * Math.max(left - CURL / 2, 0);
      let best = Infinity;
      const first = Math.max(1, Math.ceil(this.angle / TAU - 0.1));
      for (let n = first; n < first + 3; n++) {
        const rest = n * TAU - this.angle;
        const miss = Math.max(0, slow - rest, rest - fast);
        if (miss < best - 1e-6) {
          best = miss;
          this.goal = n;
        }
      }
      this.coast = left * COAST;
    }

    /** Quanto encolher agora para completar a volta e ainda sobrar o trecho final de corpo aberto. */
    dose(left) {
      const rest = this.goal * TAU - this.angle, lead = left - this.coast;
      const need = lead > 0.1 ? (rest - this.open * this.coast) / lead : rest / Math.max(left, 0.1);
      const gain = need / this.open;
      return gain <= 1 ? 0 : sat((1 - 1 / gain) / (1 - 1 / LUA.tune.flip_tuck));
    }

    /** Rotação do corpo em relação a estar em pé, no mundo. */
    get q() { return Q.axis(this.axis, this.angle); }
    /** Voltas completas, arredondadas para a posição em pé mais próxima. */
    get turns() { return Math.round(this.angle / TAU); }
    /** O quanto passou (+) ou faltou (-) para ficar em pé, em radianos. */
    get error() { return this.angle - this.turns * TAU; }

    /** Como foi a chegada: 'clean' em pé, 'stumble' torto mas segura, 'fall' no chão. */
    verdict() {
      const off = Math.abs(this.error) / DEG, T = LUA.tune;
      if (this.tuck > 0.75 || off > T.flip_stumble) return 'fall';
      return off > T.flip_clean ? 'stumble' : 'clean';
    }
  }

  LUA.Flip = Flip;
})();
