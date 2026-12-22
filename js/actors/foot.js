// PROTOTYPE - NOT FOR PRODUCTION
// Um pé que sabe ficar parado. No apoio ele tem uma posição fixa no mundo e não escorrega; para mudar de
// lugar precisa levantar, descrever um arco até o alvo e pousar no relevo. Serve para o astronauta e para o
// robô: quem decide a hora do passo e o alvo é o corpo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const V = LUA.v3, { sat, lerp, angle } = LUA.math;

  class Foot {
    /** @param {(x: number, z: number) => number} groundAt altura do chão */
    constructor(groundAt) {
      this.groundAt = groundAt;
      this.at = [0, 0, 0];
      this.yaw = 0;
      this.up = false;
      this.t = 0;
      this.from = [0, 0, 0];
      this.fromYaw = 0;
      this.time = 0.3;
      this.height = 0.1;
      this.held = 0;
    }

    /** Põe o pé no chão agora. */
    place(x, z, yaw) {
      this.at = [x, this.groundAt(x, z), z];
      this.yaw = yaw;
      this.up = false;
      this.t = 0;
      this.held = 0;
      return this;
    }

    /** Começa um passo de `time` segundos com arco de `height` metros. */
    lift(time, height) {
      this.from = this.at;
      this.fromYaw = this.yaw;
      this.time = Math.max(time, 0.08);
      this.height = height;
      this.t = 0;
      this.up = true;
    }

    /**
     * Avança o pé. O alvo pode mudar durante o passo.
     * @param {number} dt
     * @param {number[]} target [x, z]
     * @param {number} yaw
     * @returns {boolean} true no instante em que pousa
     */
    update(dt, target, yaw) {
      if (!this.up) {
        this.held += dt;
        return false;
      }
      this.t = Math.min(1, this.t + dt / this.time);
      const k = this.t * this.t * (3 - 2 * this.t);
      const x = lerp(this.from[0], target[0], k);
      const z = lerp(this.from[2], target[1], k);
      const ground = this.groundAt(x, z);
      // reta entre os apoios, sem entrar no chão
      const base = lerp(this.from[1], this.groundAt(target[0], target[1]), k);
      this.at = [x, Math.max(base + this.height * Math.sin(Math.PI * Math.min(1, this.t * 1.08)), ground), z];
      this.yaw = this.fromYaw + angle(this.fromYaw, yaw) * k;
      if (this.t < 1) return false;
      this.place(x, z, yaw);
      return true;
    }

    /** No voo, o corpo leva o pé consigo. */
    carry(at, yaw) {
      this.at = at;
      this.yaw = yaw;
      this.up = true;
      this.t = 0.5;
      this.from = at;
      this.fromYaw = yaw;
    }

    /** Fim do voo: finca onde está. */
    land() {
      this.place(this.at[0], this.at[2], this.yaw);
      return this.at;
    }

    /** Altura acima do chão. */
    get clearance() { return sat((this.at[1] - this.groundAt(this.at[0], this.at[2])) / 0.2) * 0.2; }
  }

  LUA.Foot = Foot;

  /** Inclinação do chão em um ponto, medida em volta dele: normal unitária. */
  LUA.slopeAt = function (groundAt, x, z, r) {
    return V.norm([groundAt(x - r, z) - groundAt(x + r, z), 2 * r, groundAt(x, z - r) - groundAt(x, z + r)]);
  };
})();
