// PROTOTYPE - NOT FOR PRODUCTION
// Pedras. O mundo é uma grade de células; a semente e o número da célula dizem se há pedra ali, onde e de
// que tamanho. Nada fica guardado além de um cache, e a mesma célula dá sempre a mesma pedra. Perto da borda
// das crateras grandes há mais, porque foi o impacto que as arrancou do fundo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, clamp, lerp, mod, wrapDelta, hash, hash01 } = M;

  /** Três tamanhos, cada um com a sua grade: célula (m), chance, raio mínimo e máximo (m), até onde se vê (m). */
  const CLASSES = [
    { name: 'boulder', cell: 64, chance: 0.5, min: 0.5, max: 3.4, view: 1300 },
    { name: 'stone', cell: 8, chance: 0.42, min: 0.12, max: 0.5, view: 170 },
    { name: 'pebble', cell: 2, chance: 0.6, min: 0.025, max: 0.11, view: 30 },
  ];
  const SOLID = 0.3, SHAPES = 3; // raio a partir do qual a pedra barra o caminho; formatos diferentes

  class Rocks {
    /**
     * @param {{seed: number, terrain: LUA.Terrain, landforms: object[], clear?: Array<{x: number, z: number, r:
     * number, max: number}>, placed?: object[]}} o
     *   clear: áreas sem pedra maior que `max` · placed: pedras postas à mão {x, z, r, squash, yaw, lift}
     */
    constructor({ seed, terrain, landforms, clear = [], placed = [] }) {
      Object.assign(this, {
        seed,
        terrain,
        clear,
        size: terrain.size,
        craters: landforms.filter(f => f.type === 'crater'),
        density: M.makeNoise(seed + 900),
      });
      this.cache = CLASSES.map(() => new Map());
      this.placed = placed.map((p, i) => this.finish({
        shape: i % SHAPES,
        tint: 0.55,
        squash: [1, 1, 1],
        lift: 0.35,
        yaw: 0,
        tilt: [0, 0],
        ...p,
      }));
    }

    finish(o) {
      const s = Math.max(...o.squash);
      return {
        ...o,
        y: this.terrain.height(o.x, o.z) + o.r * o.lift,
        q: Q.euler(o.yaw, o.tilt[0], o.tilt[1]),
        reach: o.r * s,
      };
    }

    /** A pedra da célula (i, j) da classe k, ou null. */
    at(k, i, j) {
      const c = CLASSES[k];
      const n = this.size / c.cell;
      const ci = mod(i, n);
      const cj = mod(j, n);
      const key = cj * n + ci;
      const cache = this.cache[k];
      if (cache.has(key)) return cache.get(key);
      const id = hash(ci, cj, this.seed + 500 + k), roll = s => hash01(id, s, 7);
      let rock = null;
      const x = (ci + 0.1 + 0.8 * roll(1)) * c.cell, z = (cj + 0.1 + 0.8 * roll(2)) * c.cell;
      let near = 0;
      for (const f of this.craters) {
        const d = Math.hypot(wrapDelta(f.x, x, this.size), wrapDelta(f.z, z, this.size)) / (f.d / 2);
        near = Math.max(near, M.smooth(0.55, 1, d) * M.smooth(2.1, 1.1, d));
      }
      const wave = this.density(x / 128, z / 128, 64);
      const chance = c.chance * clamp(0.55 + wave * 1.1 + near * 1.3, 0.06, 1.9);
      if (roll(3) < chance) {
        const r = Math.min(c.max, c.min / Math.sqrt(Math.max(1e-4, 1 - roll(4) * (1 - (c.min / c.max) ** 2))));
        const free = this.clear.every(a => r <= a.max
          || Math.hypot(wrapDelta(a.x, x, this.size), wrapDelta(a.z, z, this.size)) > a.r + r);
        if (free) {
          rock = this.finish({
            x,
            z,
            r,
            shape: Math.floor(roll(5) * SHAPES),
            tint: roll(6),
            squash: [lerp(0.8, 1.25, roll(7)), lerp(0.55, 0.95, roll(8)), lerp(0.8, 1.25, roll(9))],
            lift: lerp(0.1, 0.42, roll(10)),
            yaw: roll(11) * TAU,
            tilt: [lerp(-0.35, 0.35, roll(12)), lerp(-0.35, 0.35, roll(13))],
          });
        }
      }
      if (cache.size > 30000) cache.clear();
      cache.set(key, rock);
      return rock;
    }

    /** Pedras da classe k a até `r` metros; x e z já vêm na volta do mundo mais próxima do ponto. */
    near(k, x, z, r, out = []) {
      const c = CLASSES[k].cell;
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) {
          const s = this.at(k, i, j);
          if (s) this.push(s, x, z, r, out);
        }
      }
      return out;
    }

    push(s, x, z, r, out) {
      const dx = wrapDelta(x, s.x, this.size), dz = wrapDelta(z, s.z, this.size);
      if (dx * dx + dz * dz < r * r) out.push(dx + x === s.x && dz + z === s.z ? s : { ...s, x: x + dx, z: z + dz });
    }

    /** Esferas que barram quem anda ou pousa, a até `r` metros do ponto. */
    solids(x, z, r) {
      const list = [];
      this.near(0, x, z, r + 4, list);
      this.near(1, x, z, r + 0.6, list);
      for (const p of this.placed) this.push(p, x, z, r + p.reach + 1, list);
      return list.filter(s => s.r >= SOLID && Math.hypot(s.x - x, s.z - z) < r + s.reach).map(s => ({
        x: s.x,
        y: s.y,
        z: s.z,
        r: s.r * 0.86 * Math.min(1, (s.squash[0] + s.squash[2]) / 2),
      }));
    }
  }

  Rocks.CLASSES = CLASSES;
  Rocks.SHAPES = SHAPES;
  LUA.Rocks = Rocks;

  /**
   * Malha de uma pedra de raio 1: esfera facetada por planos sorteados, como quem quebra um bloco a marteladas.
   * @param {number} seed @param {number} detail 0 (20 faces), 1 (80), 2 (320) ou 3 (1280)
   * @returns {{verts: Float32Array, index: Uint16Array}} posição e normal intercaladas
   */
  LUA.rockMesh = function (seed, detail) {
    const rng = new M.Rng(seed);
    const noise = M.makeNoise(seed + 5);
    const t = (1 + Math.sqrt(5)) / 2;
    const base = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1],
      [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map(V.norm);
    let faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
      [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7],
      [9, 8, 1],
    ].map(f => f.map(i => base[i]));
    for (let d = 0; d < detail; d++) {
      faces = faces.flatMap(([a, b, c]) => {
        const p = V.norm(V.add(a, b)), q = V.norm(V.add(b, c)), r = V.norm(V.add(c, a));
        return [[a, p, r], [p, b, q], [r, q, c], [p, q, r]];
      });
    }
    const cuts = Array.from({ length: 15 }, () => ({
      n: V.norm([rng.gauss(), rng.gauss(), rng.gauss()]),
      d: rng.range(0.6, 0.93),
    }));
    const shape = d => {
      let r = 1.05;
      for (const c of cuts) {
        const k = V.dot(d, c.n);
        if (k > 0.05) r = Math.min(r, c.d / k);
      }
      return V.mul(
        d,
        r * (1 + 0.05 * noise(d[0] * 3 + 9, d[1] * 3 + d[2] * 2 + 9, 64)
          + (detail > 1 ? 0.025 * noise(d[0] * 9 + 20, d[2] * 9 + d[1] * 5 + 20, 64) : 0))
      );
    };
    const out = [], index = [];
    for (const f of faces) {
      const p = f.map(shape), flat = V.norm(V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0])));
      p.forEach((v, i) => {
        index.push(out.length / 6);
        out.push(...v, ...V.norm(V.add(V.mul(flat, 0.75), V.mul(f[i], 0.25))));
      });
    }
    return { verts: Float32Array.from(out), index: Uint16Array.from(index) };
  };
})();
