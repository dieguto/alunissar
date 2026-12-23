// PROTOTYPE - NOT FOR PRODUCTION
// Quem dirige o jipe quando não é quem joga. Usa os mesmos pedais e o mesmo volante, de dois jeitos:
//   rodando     escolhe o rumo como quem corre (steer.js), só que olhando mais longe, e vai na velocidade em que ainda dá para
//               fazer a curva e parar no lugar
//   manobrando  devagar e virado para o lado errado não há rumo a escolher: compara as quatro voltas possíveis, de frente e de
//               ré, com o volante no fundo para cada lado, e faz a que mais vira para o destino sem bater em nada
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, { clamp, lerp, smooth, DEG } = M;
  const GLANCE = 0.15;      // s entre duas olhadas no caminho
  const WIDTH = 1.25;       // m do meio até a lateral, com as rodas
  const EASE = 0.6;         // parte do atrito que ele se permite gastar: o resto é margem
  const TURN = [12 * DEG, 80 * DEG]; // até quanto fora do rumo vai com tudo, e com quanto já anda no passo da volta mais fechada
  const CRAWL = 2.2;        // m/s dessa volta
  const KEEN = 1.7;         // 1/s: pressa de corrigir o rumo
  const HARD = 0.85;        // do volante: no fundo dele a traseira sai
  const JAM = { speed: 0.35, time: 0.9, back: 1.5 }; // m/s, s: parado querendo andar, e por quanto tempo dá ré
  // manobra. speed e off: m/s e rad do rumo em que ela começa · reach e step: m que cada volta cobre, conferidos de quanto em
  // quanto · nose e r: m do meio à ponta que vai na frente, e o raio dela · wall, back, change: custo, em rad, de bater, da ré e
  // de trocar de marcha
  const SHUNT = { speed: 3.2, off: 50 * DEG, reach: 3.5, step: 0.5, nose: 0.85, r: 1.15, wall: 4, back: 0.35, change: 0.4 };
  const MOVES = [1, -1].flatMap(gear => [-1, 1].map(wheel => ({ gear, wheel }))); // gear -1: ré · wheel 1: direita
  const WALL = 0.55;        // custo do caminho a partir do qual o melhor rumo ainda é ruim, e ele tira o pé
  const PAST = { near: 9, off: 55 * DEG }; // m e rad: passou do ponto por pouco. Dar a volta demora mais que ir a pé

  class Driver {
    /** @param {LUA.Rover} rover @param {(p: number[], reach: number) => object[]} blocks o que o jipe não pode acertar */
    constructor(rover, blocks) {
      Object.assign(this, { rover, blocks, turn: 0, tight: 0, glance: 0, near: [], move: null, jam: 0, back: 0 });
      /** Chegou, ou chegou perto o bastante para o resto ser a pé: os pés estão no freio. */
      this.there = false;
    }

    /** m/s² com que ele freia e faz curva. */
    static get hold() { return EASE * LUA.tune.jeep_grip * LUA.tune.gravity; }
    /** m para parar daqui, com a margem. */
    static brakes(speed) { return speed * speed / (2 * Driver.hold); }

    /**
     * Segundos para o jipe cobrir uma distância saindo de `speed` e parando no fim.
     * @param {number} far m @param {number} [speed] m/s
     */
    static time(far, speed = 0) {
      const { jeep_accel: a, jeep_top: top } = LUA.tune, b = Driver.hold;
      const peak = Math.min(top, Math.sqrt((2 * far + speed * speed / a) / (1 / a + 1 / b))); // o pico de um percurso curto
      const run = (peak * peak - speed * speed) / (2 * a) + peak * peak / (2 * b);
      return (peak - speed) / a + peak / b + Math.max(0, far - run) / peak;
    }

    /**
     * Os pedais e o volante deste quadro.
     * @param {number[]} to [x, z] @param {{stop?: number, rush?: boolean, top?: number}} [o] stop: a que distância parar ·
     * rush: passa por lá sem frear · top: m/s que ele não passa
     */
    drive(dt, to, { stop = 0, rush = false, top = Infinity } = {}) {
      const { rover } = this, { p } = rover, T = LUA.tune, dx = to[0] - p[0], dz = to[1] - p[2], all = Math.hypot(dx, dz) || 1e-6;
      const far = all - stop, pace = rover.pace, bearing = Math.atan2(-dx, -dz);
      this.there = !rush && (far < 0.4 || this.there || all < PAST.near && Math.abs(M.angle(rover.yaw, bearing)) > PAST.off);
      if (this.there) return LUA.Rover.HOLD;
      this.look(dt, p, [dx / all, dz / all], all, pace);
      const off = M.angle(rover.yaw, bearing - this.turn), wide = Math.abs(off); // > 0: à esquerda
      if (this.back > 0) return this.reverse(dt, off);
      if (wide > SHUNT.off && Math.abs(pace) < SHUNT.speed) return this.shunt(dt, off, pace);
      this.move = null;
      const bend = lerp(Math.min(T.jeep_top, top), CRAWL, smooth(...TURN, wide)), room = Math.sqrt(2 * Driver.hold * Math.max(far, 0));
      const want = Math.min(bend, rush ? Infinity : room) * lerp(1, 0.35, smooth(WALL, 1, this.tight));
      const lead = want - pace, steer = clamp(this.wheelFor(-off * KEEN, pace), -HARD, HARD);
      // o freio que a distância pede, mais o que falta para a velocidade certa
      const brake = lead < 0 ? pace * pace / (2 * Math.max(rush ? Infinity : far, 0.5)) / T.jeep_brake - lead * 0.7 : 0;
      this.unjam(dt, want, pace);
      return { gas: clamp(lead * 1.2, 0, 1), steer, brake: clamp(brake, 0, 1), hand: false };
    }

    /** Volante para girar a `rate` rad/s (direita > 0) nesta velocidade. */
    wheelFor(rate, pace) {
      const angle = Math.atan(LUA.Rover.SHAPE.axle * rate / Math.max(Math.abs(pace), 1));
      return angle / this.rover.lock(LUA.tune.gravity);
    }

    /** Confere o caminho até onde ele levaria para parar, e escolhe por que lado passar. */
    look(dt, p, want, all, pace) {
      this.glance -= dt;
      if (this.glance > 0) return;
      this.glance = GLANCE;
      const reach = Math.min(all, 6 + Driver.brakes(pace)), blocks = this.blocks(p, Math.max(reach, SHUNT.reach) + 2);
      const way = LUA.steer({ at: [p[0], p[2]], want, reach, radius: WIDTH, blocks, last: this.turn });
      this.turn = way.turn;
      this.tight = way.tight;
      this.near = blocks.filter(b => Math.hypot(b.x - p[0], b.z - p[2]) < SHUNT.reach + SHUNT.nose + SHUNT.r + b.r);
    }

    // ---- manobra
    /** Escolhe a volta mais barata e pisa nela. @param {number} off rad até o rumo, > 0: à esquerda */
    shunt(dt, off, pace) {
      const round = LUA.Rover.SHAPE.axle / Math.tan(HARD * LUA.tune.jeep_steer * DEG); // m: raio com o volante no fundo
      const cost = m => {
        const left = off + m.gear * m.wheel * SHUNT.reach / round; // o que ainda falta virar no fim dela
        return Math.abs(M.angle(0, left)) + SHUNT.wall * (1 - this.free(m, round) / SHUNT.reach)
          + (m.gear < 0 ? SHUNT.back : 0) + (this.move && this.move !== m ? SHUNT.change : 0);
      };
      this.move = MOVES.reduce((a, b) => cost(b) < cost(a) ? b : a);
      const { gear, wheel } = this.move, rolling = pace * gear;
      this.unjam(dt, CRAWL, pace);
      if (rolling < -0.3) return { gas: 0, steer: wheel * HARD, brake: 1, hand: false }; // ainda rola para o outro lado
      return { gas: gear * clamp((CRAWL - rolling) * 1.2, 0, 1), steer: wheel * HARD, brake: 0, hand: false };
    }

    /** m livres nesta volta, com a ponta que vai na frente varrendo o caminho. */
    free({ gear, wheel }, round) {
      const { rover: { p, yaw } } = this;
      let [x, , z] = p;
      for (let s = 0; s < SHUNT.reach; s += SHUNT.step) {
        const a = yaw - gear * wheel * s / round, fx = -Math.sin(a) * gear, fz = -Math.cos(a) * gear;
        const nx = x + fx * SHUNT.nose, nz = z + fz * SHUNT.nose;
        if (this.near.some(b => Math.hypot(b.x - nx, b.z - nz) < b.r + SHUNT.r)) return s;
        x += fx * SHUNT.step;
        z += fz * SHUNT.step;
      }
      return SHUNT.reach;
    }

    unjam(dt, want, pace) {
      this.jam = want > 1 && Math.abs(pace) < JAM.speed ? this.jam + dt : 0;
      if (this.jam < JAM.time) return;
      this.jam = 0;
      this.back = JAM.back;
    }

    /** Empacou em alguma coisa que não via: dá ré, com o volante ao contrário, e a frente vira para o rumo. */
    reverse(dt, off) {
      this.back -= dt;
      return { gas: -1, steer: off > 0 ? HARD : -HARD, brake: 0, hand: false };
    }
  }

  LUA.Driver = Driver;
})();
