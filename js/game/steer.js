// PROTOTYPE - NOT FOR PRODUCTION
// Para onde correr sem bater em nada. Não há labirinto na Lua, só pedra, nave e gente: em vez de procurar caminho,
// olha uns metros à frente em vários rumos e fica com o que menos se afasta do desejado e passa livre.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, { sat, DEG } = M;
  const STEP = 11 * DEG, MOST = 121 * DEG; // de quanto em quanto se olha, e até onde vale desviar
  const ROOM = 0.35;                       // m de folga ao lado do corpo
  const LOOK = [0.5, 1.1, 1.8];            // s à frente em que se confere se alguém vai estar perto
  const FEAR = 4.2;                        // m: a esta distância de quem persegue já não assusta
  const COST = { block: 7, foe: 2.6, waver: 0.12 };

  /** Quanto falta de caminho livre no rumo (dx, dz), de 0 (tudo livre) a 1 (parede no nariz). */
  function blocked(at, dx, dz, reach, radius, blocks) {
    let worst = 0;
    for (const b of blocks) {
      const ox = b.x - at[0], oz = b.z - at[1], along = ox * dx + oz * dz;
      if (along < -b.r || along > reach + b.r) continue;
      const wide = b.r + radius + ROOM, side = Math.abs(ox * dz - oz * dx);
      if (side >= wide) continue;
      const near = along - Math.sqrt(wide * wide - side * side);
      if (along < 0 && near < -radius) continue; // já está passando
      worst = Math.max(worst, 1 - sat(near / reach) * 0.85);
    }
    return worst;
  }

  /** Quanto este rumo leva para perto de quem persegue. */
  function danger(at, dx, dz, speed, foes) {
    let sum = 0;
    for (const f of foes) for (const t of LOOK) {
      const far = Math.hypot(at[0] + dx * speed * t - f.x - f.vx * t, at[1] + dz * speed * t - f.z - f.vz * t);
      sum += Math.max(0, 1 - far / FEAR) / LOOK.length;
    }
    return sum;
  }

  /**
   * @param {{at: number[], want: number[], reach: number, radius: number, blocks: Array<{x: number, z: number, r:
   * number}>, foes?: Array<{x: number, z: number, vx: number, vz: number}>, speed?: number, last?: number}} o
   *   at: [x, z] · want: direção desejada, unitária · reach: até onde olhar (m) · foes: de quem fugir · last: desvio da
   *   vez passada, para não ficar indeciso na frente de uma pedra
   * @returns {{dir: number[], turn: number, tight: number}} direção unitária, quanto ela se afasta da desejada (rad) e quanto
   * lhe falta de caminho livre, de 0 a 1
   */
  LUA.steer = function ({ at, want, reach, radius, blocks, foes = [], speed = 0, last = 0 }) {
    let best = null;
    for (let a = 0; a <= MOST; a += STEP) for (const turn of a ? [a, -a] : [0]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      const dx = want[0] * c - want[1] * s, dz = want[0] * s + want[1] * c;
      const tight = blocked(at, dx, dz, reach, radius, blocks), cost = Math.abs(turn)
        + COST.block * tight
        + COST.foe * danger(at, dx, dz, speed, foes)
        + COST.waver * Math.abs(turn - last);
      if (!best || cost < best.cost) best = { cost, dir: [dx, dz], turn, tight };
    }
    return best;
  };

  /**
   * Em quantos segundos quem corre a `speed` alcança um alvo que segue em linha reta.
   * @param {number[]} from [x, z] @param {number} speed @param {number[]} to @param {number[]} vel do alvo
   * @returns {number} Infinity se nunca
   */
  LUA.leadTime = function (from, speed, to, vel) {
    const x = to[0] - from[0], z = to[1] - from[1];
    const a = vel[0] ** 2 + vel[1] ** 2 - speed * speed, b = 2 * (x * vel[0] + z * vel[1]), c = x * x + z * z;
    if (Math.abs(a) < 1e-6) return b < 0 ? -c / b : Infinity;
    const d = b * b - 4 * a * c;
    if (d < 0) return Infinity;
    const [t1, t2] = [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)].sort((p, q) => p - q);
    return t1 > 0 ? t1 : t2 > 0 ? t2 : Infinity;
  };
})();
