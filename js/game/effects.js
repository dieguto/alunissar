// PROTOTYPE - NOT FOR PRODUCTION
// O que um corpo deixa no mundo quando toca nele: marca no pó, grãos no ar e som. Quem anda ou pousa só
// avisa o que aconteceu; aqui se decide o que aparece e o que se ouve.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { sat, lerp } = M;
  const HEARING = 26; // m: até onde se ouve o robô pelo rádio

  class Effects {
    /** @param {{tracks: LUA.Tracks, dust: LUA.Dust, audio: LUA.Audio, surface: LUA.Surface}} o */
    constructor({ tracks, dust, audio, surface }) {
      Object.assign(this, { tracks, dust, audio, surface, ear: [0, 0, 0] });
      this.puffs = 0;
    }

    /** Volume de um som que acontece no ponto p, de 0 a 1. */
    loud(p) { return sat(1.15 - V.dist(p, this.ear) / HEARING); }

    /** Uma bota ou pata tocou o chão. */
    footfall(kind, { pos, yaw, strength }, vel) {
      const loud = this.loud(pos), metal = this.surface.onRamp(pos[0], pos[2]);
      if (loud > 0.02) {
        this.audio.play(metal ? 'ladder' : kind === 'boot' ? 'step' : 'robotStep', { strength: strength * loud });
      }
      if (metal) return;
      this.tracks.stamp(kind, pos[0], pos[2], yaw, 0.6 + 0.4 * strength);
      this.dust.step(pos, vel, kind === 'boot' ? strength : strength * 0.55);
    }

    /** Um corpo saiu do chão num pulo. */
    jump(kind, pos, vel) {
      const loud = this.loud(pos);
      if (loud > 0.02) this.audio.play('jump', { strength: loud * (kind === 'boot' ? 1 : 0.6) });
      this.dust.spray(pos, {
        count: 16, up: 0.7, out: 0.5, lean: [vel[0] * 0.2, vel[2] * 0.2], size: 0.045, alpha: 0.45, radius: 0.2,
      });
    }

    /** Um corpo caiu de pé a `speed` m/s. */
    landing(kind, pos, speed, vel) {
      if (speed < 0.9) return;
      const hard = sat((speed - 0.9) / 2.4);
      this.dust.spray(pos, {
        count: Math.round(lerp(14, 70, hard)),
        up: 0.5 + 1.4 * hard,
        out: 0.6 + 1.3 * hard,
        lean: [vel[0] * 0.3, vel[2] * 0.3],
        size: 0.05,
        alpha: 0.5,
        radius: 0.24,
      });
      const loud = this.loud(pos);
      if (loud > 0.02) {
        this.audio.play('land', { strength: loud * lerp(0.25, 1, hard) * (kind === 'boot' ? 1 : 0.6) });
      }
    }

    /** Um empurrão do mastro no chão. */
    drive(pos) {
      this.audio.play('drill');
      this.dust.spray(pos, { count: 12, up: 0.5, out: 0.35, size: 0.035, alpha: 0.45, radius: 0.04 });
      this.tracks.stamp('hole', pos[0], pos[2], 0, 0.8);
    }

    /** Motor e jatos de atitude da nave, a cada quadro. @param {LUA.Lander} lander */
    engine(dt, lander) {
      const nozzle = lander.point(lander.anchors.nozzle.at), down = V.mul(lander.up, -1);
      if (lander.throttle > 0.02 && down[1] < -0.3) {
        const drop = nozzle[1] - this.surface.terrain.height(nozzle[0], nozzle[2]);
        const reach = drop / -down[1];
        const hit = V.mad(nozzle, down, reach);
        this.dust.blast(dt, hit, Math.max(reach, 0.2), lander.throttle);
      }
      this.puffs += dt * 60;
      if (this.puffs < 2) return;
      this.puffs = 0;
      lander.jets.forEach((k, i) => {
        if (k > 0.25) this.dust.puff(lander.point(lander.anchors.rcs[i].at), lander.dir(lander.anchors.rcs[i].dir));
      });
    }

    /** Marcas do pouso: o halo do jato e os quatro pratos. */
    scorch(lander) {
      const [x, , z] = lander.pos;
      this.tracks.stamp('blast', x, z, lander.yaw);
      for (const p of lander.anchors.pads) {
        const at = lander.point(p);
        this.tracks.stamp('pad', at[0], at[2], lander.yaw);
      }
    }

    /** Primeiro toque de uma perna, a `speed` m/s. */
    touch(lander, speed) {
      this.audio.play('touchdown', { strength: sat(speed / 3) });
      for (const p of lander.anchors.pads) {
        this.dust.spray(lander.point(p), { count: 40, up: 0.8, out: 2.2, size: 0.09, alpha: 0.5, radius: 0.5 });
      }
    }
  }

  LUA.Effects = Effects;
})();
