// PROTOTYPE - NOT FOR PRODUCTION
// O chão que os pés sentem: o relevo e, quando o porão está aberto, a rampa e o piso dele.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const V = LUA.v3;

  class Surface {
    /** @param {LUA.Terrain} terrain */
    constructor(terrain) {
      this.terrain = terrain;
      this.ramp = null;
    }

    /**
     * Abre a rampa entre dois pontos do mundo.
     * @param {number[]} hinge dobradiça, em cima @param {number[]} tip ponta, no chão
     * @param {number} half meia largura (m) @param {number} back piso plano para dentro do porão (m)
     */
    openRamp(hinge, tip, half, back) {
      const dx = tip[0] - hinge[0];
      const dz = tip[2] - hinge[2];
      const run = Math.hypot(dx, dz);
      const slope = (tip[1] - hinge[1]) / run;
      const dir = [dx / run, dz / run];
      this.ramp = { hinge, dir, run, slope, half, back, normal: V.norm([-dir[0] * slope, 1, -dir[1] * slope]) };
    }

    closeRamp() { this.ramp = null; }

    /** Altura da rampa em (x, z), ou -Infinity fora dela. */
    rampHeight(x, z) {
      const r = this.ramp;
      if (!r) return -Infinity;
      const dx = x - r.hinge[0];
      const dz = z - r.hinge[2];
      const along = dx * r.dir[0] + dz * r.dir[1];
      const side = Math.abs(dz * r.dir[0] - dx * r.dir[1]);
      if (side > r.half || along < -r.back || along > r.run) return -Infinity;
      return r.hinge[1] + Math.max(along, 0) * r.slope;
    }

    onRamp(x, z) { return this.rampHeight(x, z) > this.terrain.height(x, z); }

    height(x, z) { return Math.max(this.terrain.height(x, z), this.rampHeight(x, z)); }

    normal(x, z, step) {
      if (!this.onRamp(x, z)) return this.terrain.normal(x, z, step);
      const r = this.ramp, along = (x - r.hinge[0]) * r.dir[0] + (z - r.hinge[2]) * r.dir[1];
      return along < 0 ? [0, 1, 0] : r.normal;
    }
  }

  LUA.Surface = Surface;
})();
