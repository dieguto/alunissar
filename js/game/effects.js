// PROTOTYPE - NOT FOR PRODUCTION
// O que um corpo deixa no mundo quando toca nele: marca no pó, grãos no ar e som. Quem anda ou pousa só
// avisa o que aconteceu; aqui se decide o que aparece e o que se ouve.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { sat, lerp, smooth } = M;
  const HEARING = 26; // m: até onde se ouve o robô pelo rádio
  const CLEAR = { near: 45, far: 260, least: 0.12 }; // m em que a poeira de uma nave vai do detalhe todo ao mínimo

  class Effects {
    /** @param {{tracks: LUA.Tracks, dust: LUA.Dust, audio: LUA.Audio, surface: LUA.Surface}} o */
    constructor({ tracks, dust, audio, surface }) {
      Object.assign(this, { tracks, dust, audio, surface, ear: [0, 0, 0] });
      this.puffs = new WeakMap(); // por nave, quando os jatos soltaram o último sopro
      this.now = 0;
      this.lastThud = -1;
    }

    /** Relógio dos efeitos que não podem se repetir a cada quadro. */
    tick(dt) { this.now += dt; }

    /** Volume de um som que acontece no ponto p, de 0 a 1. */
    loud(p) { return sat(1.15 - V.dist(p, this.ear) / HEARING); }

    /** Fração dos grãos de pó que vale a pena soltar no ponto p. */
    detail(p) { return lerp(1, CLEAR.least, smooth(CLEAR.near, CLEAR.far, V.dist(p, this.ear))); }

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

    /** O corpo todo bateu no chão. @param {Array<{pos: number[], speed: number, part: string}>} hits */
    thud(hits) {
      const worst = hits.reduce((a, b) => b.speed > a.speed ? b : a), hard = sat(worst.speed / 3);
      if (this.now - this.lastThud < 0.09) return;
      this.lastThud = this.now;
      this.dust.spray(worst.pos, {
        count: Math.round(lerp(10, 90, hard)), up: 0.3 + 1.3 * hard, out: 0.5 + 1.6 * hard, size: 0.055, alpha: 0.5,
        radius: 0.3,
      });
      const loud = this.loud(worst.pos);
      if (loud < 0.02) return;
      this.audio.play('thud', { strength: loud * lerp(0.2, 1, hard) });
      if (hits.some(h => h.part === 'head' && h.speed > 1)) this.audio.play('helmet', { strength: loud * hard });
    }

    /** Começo de um mortal: só o traje roçando, que é o que se ouve de dentro. */
    whirl(pos) {
      const loud = this.loud(pos);
      if (loud > 0.02) this.audio.play('whirl', { strength: loud });
    }

    /** Um empurrão do mastro no chão, para dentro ou para fora. */
    drive(pos) {
      const loud = this.loud(pos);
      if (loud > 0.02) this.audio.play('drill', { strength: loud });
      this.dust.spray(pos, { count: 12, up: 0.5, out: 0.35, size: 0.035, alpha: 0.45, radius: 0.04 });
      this.tracks.stamp('hole', pos[0], pos[2], 0, 0.8);
    }

    /** A vareta de uma bandeira abriu. */
    unfurl(pos) {
      const loud = this.loud(pos);
      if (loud > 0.02) this.audio.play('unfurl', { strength: loud });
    }

    /** O mastro saiu do chão e trouxe terra junto. */
    uproot(pos) {
      this.dust.spray(pos, { count: 36, up: 1.1, out: 0.6, size: 0.045, alpha: 0.5, radius: 0.06 });
      this.unfurl(pos);
    }

    /** Motor e jatos de atitude da nave, a cada quadro. @param {LUA.Lander} lander */
    engine(dt, lander) {
      const nozzle = lander.point(lander.anchors.nozzle.at), down = V.mul(lander.up, -1);
      if (lander.throttle > 0.02 && down[1] < -0.3) {
        const drop = nozzle[1] - this.surface.terrain.height(nozzle[0], nozzle[2]);
        const reach = drop / -down[1];
        const hit = V.mad(nozzle, down, reach);
        this.dust.blast(dt, hit, Math.max(reach, 0.2), lander.throttle, this.detail(hit));
      }
      if (this.now - (this.puffs.get(lander) || -1) < 1 / 30) return;
      this.puffs.set(lander, this.now);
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
      const loud = this.loud(lander.pos);
      if (loud > 0.02) this.audio.play('touchdown', { strength: loud * sat(speed / 3) });
      for (const p of lander.anchors.pads) {
        this.dust.spray(lander.point(p), { count: 40, up: 0.8, out: 2.2, size: 0.09, alpha: 0.5, radius: 0.5 });
      }
    }
  }

  LUA.Effects = Effects;
})();
