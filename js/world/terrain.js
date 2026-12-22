// PROTOTYPE - NOT FOR PRODUCTION
// O chão da Lua. Duas camadas de altura, somadas:
//   macro   2048² amostras de 4 m    -> 8192 m, serras e crateras de 24 a 650 m, interpolada por B-spline cúbica
//   detalhe 1024² amostras de 0,25 m -> 256 m, crateras de 0,9 a 9 m e lombadas, interpolada bilinear
// As duas se repetem sem emenda, então andar 8 km em linha reta dá a volta na Lua. A física usa
// exatamente os mesmos números e a mesma interpolação que o vertex shader: ninguém afunda nem flutua.
//
// Sombra do relevo: o Sol fica sempre no eixo +X, então basta varrer cada linha do mapa vindo do Sol e
// guardar a altura da sombra S. Um ponto está no escuro quando y < S. Custa uma passada e serve para o
// chão, para os bonecos e para as regras do jogo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const { TAU, clamp, sat, lerp, smooth, mod, wrapDelta, Rng } = LUA.math;

  const MACRO_N = 2048, MACRO_CELL = 4, DETAIL_N = 1024, DETAIL_CELL = 0.25;
  const SIZE = MACRO_N * MACRO_CELL;
  const SUN_HALF = 0.00465; // meio diâmetro aparente do Sol, em radianos: a largura da penumbra
  const SLOPES = [0.05, 0.19, 0.42, 0.9]; // inclinações do Sol, vistas do chão local, com sombra de detalhe pronta

  /** Soma em `out` uma oitava de ruído de gradiente, `period` células na largura; `shape` molda cada valor. */
  function addNoise(out, n, period, amp, seed, shape = null) {
    const rng = new Rng(seed);
    const S = 1024;
    const perm = new Uint16Array(S * 2);
    const gx = new Float32Array(S);
    const gy = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      perm[i] = i;
      const a = rng.next() * TAU;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    for (let i = S - 1; i > 0; i--) {
      const j = rng.int(0, i), t = perm[i];
      perm[i] = perm[j];
      perm[j] = t;
    }
    perm.copyWithin(S, 0, S);
    const p0 = new Uint16Array(n);
    const p1 = new Uint16Array(n);
    const U = new Float32Array(n);
    const W = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * period / n, f = Math.floor(x), u = x - f;
      p0[i] = perm[f];
      p1[i] = perm[(f + 1) % period];
      U[i] = u;
      W[i] = u * u * u * (u * (u * 6 - 15) + 10);
    }
    for (let j = 0; j < n; j++) {
      const y = j * period / n;
      const f = Math.floor(y);
      const v = y - f;
      const sv = W[j];
      const f1 = (f + 1) % period;
      const row = j * n;
      for (let i = 0; i < n; i++) {
        const a = perm[p0[i] + f];
        const b = perm[p1[i] + f];
        const c = perm[p0[i] + f1];
        const d = perm[p1[i] + f1];
        const u = U[i];
        const su = W[i];
        const top = gx[a] * u + gy[a] * v, bottom = gx[c] * u + gy[c] * (v - 1);
        const t = top + (gx[b] * (u - 1) + gy[b] * v - top) * su;
        const e = bottom + (gx[d] * (u - 1) + gy[d] * (v - 1) - bottom) * su;
        const x = (t + (e - t) * sv) * 1.5;
        out[row + i] += shape ? amp * shape(x) : amp * x;
      }
    }
  }

  /**
   * Perfil de uma cratera de impacto simples, em metros, a `r` raios do centro. Tigela parabólica, borda
   * erguida e manto de ejeção que cai com r^-3,2; a junção é um mínimo suave, mais largo nas velhas.
   */
  function craterProfile(r, depth, rim, floor, soft) {
    const q = floor > 0 ? sat((r - floor) / (1 - floor)) + Math.max(0, r - 1) : r;
    const inside = -depth + (depth + rim) * q * q, outside = rim * BLANKET[r * 100 | 0];
    const gap = soft - Math.abs(inside - outside), low = inside < outside ? inside : outside;
    return gap > 0 ? low - gap * gap / (4 * soft) : low;
  }

  /** Manto de ejeção pronto para r de 0 a 3, em passos de 0,01: a potência é cara e roda milhões de vezes. */
  const BLANKET = Float32Array.from({ length: 302 }, (_, i) => {
    const r = i / 100;
    return Math.pow(Math.max(r, 0.3), -3.2) * smooth(3, 1.6, r);
  });

  /** Estampa uma cratera em um mapa que se repete. `tone` recebe o clarão do material fresco. */
  function stampCrater(map, n, cell, c, tone) {
    const R = c.d / 2;
    const reach = Math.ceil(R * 3 / cell);
    const ci = Math.round(c.x / cell);
    const cj = Math.round(c.z / cell);
    const soft = (c.depth + c.rim) * lerp(0.55, 0.1, c.fresh);
    const irregular = c.d > 14 * cell;
    const a1 = c.phase;
    const a2 = c.phase * 2.7;
    const a3 = c.phase * 5.1;
    const limit = 9 * R * R;
    const last = n - 1; // n é potência de dois: `& last` dá a volta no mapa
    const floor = c.floor || 0;
    for (let j = -reach; j <= reach; j++) {
      const dz = (cj + j) * cell - c.z, row = (cj + j & last) * n;
      for (let i = -reach; i <= reach; i++) {
        const dx = (ci + i) * cell - c.x, d2 = dx * dx + dz * dz;
        if (d2 >= limit) continue;
        let r = Math.sqrt(d2) / R;
        if (irregular && r > 0.05 && r < 2) {
          const a = Math.atan2(dz, dx), k = smooth(2, 1.3, r);
          r /= 1 + k * (0.05 * Math.sin(2 * a + a1) + 0.035 * Math.sin(3 * a + a2) + 0.025 * Math.sin(5 * a + a3));
        }
        const k = row + (ci + i & last);
        map[k] += craterProfile(r, c.depth, c.rim, floor, soft);
        if (tone && c.fresh > 0.6) tone[k] += 0.5 * (c.fresh - 0.6) * Math.exp(-r * r * 0.6);
      }
    }
  }

  /** Lista de crateras com N(>D) proporcional a D^-2, a distribuição medida na superfície da Lua. */
  function rollCraters(rng, size, density, dMin, dMax, aging) {
    const list = [], n = Math.round(density * size * size / (dMin * dMin));
    for (let i = 0; i < n; i++) {
      const d = dMin / Math.sqrt(Math.max(rng.next(), (dMin / dMax) ** 2));
      const fresh = 0.1 + 0.9 * rng.next() ** aging;
      list.push({
        x: rng.next() * size,
        z: rng.next() * size,
        d,
        fresh,
        depth: 0.19 * d * (0.25 + 0.75 * fresh),
        rim: 0.036 * d * fresh,
        phase: rng.next() * TAU,
      });
    }
    return list;
  }

  /**
   * Varre cada linha vindo do Sol (+X) e devolve S - h: quanto a sombra passa da altura do chão (negativo = no sol).
   * @returns {{rise: Float32Array, far: Float32Array|null}} `far` é a distância até quem faz a sombra
   */
  function sweepShadow(h, n, cell, slope, wantFar) {
    const rise = new Float32Array(n * n);
    const far = wantFar ? new Float32Array(n * n) : null;
    const drop = cell * slope;
    for (let j = 0; j < n; j++) {
      const row = j * n;
      let s = -1e9, d = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = n - 1; i >= 0; i--) { // duas voltas: a primeira só aquece a emenda
          const next = h[row + (i + 1 === n ? 0 : i + 1)];
          if (next >= s) {
            s = next;
            d = 0;
          }
          s -= drop;
          d += cell;
          if (pass) {
            rise[row + i] = s - h[row + i];
            if (far) far[row + i] = d;
          }
        }
      }
    }
    return { rise, far };
  }

  /** Níveis menores por média de blocos 2x2. */
  function mipChain(data, n) {
    const levels = [];
    for (let m = n >> 1, src = data, w = n; m >= 1; src = levels[levels.length - 1].data, w = m, m >>= 1) {
      const out = new Float32Array(m * m);
      for (let j = 0; j < m; j++) {
        for (let i = 0; i < m; i++) {
          const a = j * 2 * w + i * 2;
          out[j * m + i] = (src[a] + src[a + 1] + src[a + w] + src[a + w + 1]) / 4;
        }
      }
      levels.push({ w: m, h: m, data: out });
    }
    return levels;
  }

  class Terrain {
    /** @param {{seed: number, tune: object, landforms: object[]}} o */
    constructor({ seed, tune, landforms }) {
      this.seed = seed;
      this.tune = tune;
      this.landforms = landforms;
      this.size = SIZE;
      this.sunSlope = Math.tan(tune.sun_elevation * LUA.math.DEG);
    }

    /** Gera tudo em etapas. Cada `yield` devolve o progresso, de 0 a 1, para a tela de carga respirar. */
    *build() {
      yield* this.buildMacro();
      yield* this.buildDetail();
      return this;
    }

    *buildMacro() {
      const n = MACRO_N;
      const total = n * n;
      const t = this.tune;
      const seed = this.seed;
      const h = new Float32Array(total);
      const tone = new Float32Array(total);
      const amp = new Float32Array(total);
      const flat = this.landforms.find(f => f.type === 'flat');
      const rough = new Float32Array(total);
      const peaks = new Float32Array(total);
      const veil = new Float32Array(total);
      [[6, 10], [12, 6], [24, 3.2]].forEach(([p, a], i) => addNoise(h, n, p, a * t.plain_relief, seed + i));
      yield 0.12;
      [[48, 1.7], [96, 0.9], [192, 0.5], [384, 0.25]].forEach(([p, a], i) => addNoise(
        rough, n, p, a * t.plain_relief, seed + 10 + i
      ));
      yield 0.3;
      // crista arredondada: sem chuva nem vento, a montanha da Lua é lombada
      const ridge = x => (1.12 - Math.sqrt(x * x + 0.0225)) ** 2;
      [[4, 1], [8, 0.55], [16, 0.28], [32, 0.12]].forEach(([p, a], i) => addNoise(
        peaks, n, p, a, seed + 20 + i, ridge
      ));
      yield 0.42;
      addNoise(veil, n, 5, 1, seed + 30);
      addNoise(tone, n, 9, 0.35, seed + 31);
      addNoise(tone, n, 40, 0.18, seed + 32);
      addNoise(amp, n, 56, 0.45, seed + 33);
      yield 0.54;
      const height = t.mountain_height;
      const relief = t.detail_relief;
      const square = at => Float32Array.from({ length: n }, (_, i) => wrapDelta(at, i * MACRO_CELL, SIZE) ** 2);
      const x2 = square(0), fx2 = square(flat.x), fz2 = square(flat.z);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, r = Math.sqrt(x2[i] + x2[j]), v = veil[k];
        const near = smooth(flat.r * 0.5, flat.r * 2.6, Math.sqrt(fx2[i] + fz2[j]));
        // a planície fica no meio; as serras fecham o horizonte, com vãos onde o véu é baixo
        const massif = r < 450 ? 0 : smooth(950 + 500 * v, 2500 + 500 * v, r) * smooth(-0.55, 0.3, v);
        h[k] += rough[k] * (0.12 + 0.88 * near) + (massif > 0 ? height * massif * (peaks[k] / 1.95) ** 1.7 : 0);
        tone[k] = 0.42 + tone[k] + 0.4 * massif;
        amp[k] = lerp(0.3, clamp(0.85 + amp[k], 0.45, 1.25), near) * (1 - 0.45 * massif) * relief;
      }
      yield 0.6;
      const rng = new Rng(seed + 40);
      for (const c of rollCraters(rng, SIZE, t.crater_density, 24, 650, 2.6)) {
        if (this.allows(c)) stampCrater(h, n, MACRO_CELL, c, tone);
      }
      for (const f of this.landforms) {
        if (f.type === 'crater') stampCrater(h, n, MACRO_CELL, { fresh: 0.85, phase: 1.3, ...f }, tone);
        if (f.type === 'hill') this.stampHill(h, f);
      }
      yield 0.72;
      // o que a B-spline devolve em cima de cada amostra é uma média 1-4-1; a inclinação e a sombra saem dela
      const s = new Float32Array(total);
      const data = new Float32Array(total * 4);
      const up = j => (j ? j - 1 : n - 1) * n;
      const down = j => (j + 1 === n ? 0 : j + 1) * n;
      for (let j = 0; j < n; j++) for (let i = 0, a = up(j), b = j * n, c = down(j); i < n; i++) {
        const l = i ? i - 1 : n - 1;
        const r = i + 1 === n ? 0 : i + 1;
        const L = h[a + l] + 4 * h[b + l] + h[c + l];
        const C = h[a + i] + 4 * h[b + i] + h[c + i];
        const R = h[a + r] + 4 * h[b + r] + h[c + r];
        const k = b + i;
        s[k] = (L + 4 * C + R) / 36;
        data[k * 4] = (R - L) / (12 * MACRO_CELL);
        data[k * 4 + 1] = (h[c + l] + 4 * h[c + i] + h[c + r] - h[a + l] - 4 * h[a + i] - h[a + r])
          / (12 * MACRO_CELL);
        data[k * 4 + 2] = amp[k];
        data[k * 4 + 3] = sat(tone[k]);
      }
      yield 0.8;
      const { rise, far } = sweepShadow(s, n, MACRO_CELL, this.sunSlope, true);
      const shade = new Float32Array(total * 2);
      for (let k = 0; k < total; k++) {
        shade[k * 2] = Math.max(rise[k], -200);
        shade[k * 2 + 1] = Math.max(0.05, far[k] * SUN_HALF);
      }
      this.macro = { n, cell: MACRO_CELL, height: h, data, shade };
      yield 0.86;
    }

    /** Afasta crateras sorteadas grandes da zona de pouso e do relevo desenhado à mão. */
    allows(c) {
      return this.landforms.every(f => {
        const d = Math.hypot(wrapDelta(f.x, c.x, SIZE), wrapDelta(f.z, c.z, SIZE));
        const own = f.type === 'crater' ? f.d / 2 : f.r;
        return d > own + c.d * (f.type === 'flat' ? 0.9 : 0.5) || (f.type === 'hill' && c.d < 40);
      });
    }

    stampHill(h, f) {
      const n = MACRO_N;
      const reach = Math.ceil(f.r * 2.2 / MACRO_CELL);
      const ci = Math.round(f.x / MACRO_CELL);
      const cj = Math.round(f.z / MACRO_CELL);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
        const dx = (ci + i) * MACRO_CELL - f.x;
        const dz = (cj + j) * MACRO_CELL - f.z;
        const r = Math.hypot(dx, dz * 1.15) / f.r;
        h[mod(cj + j, n) * n + mod(ci + i, n)] += f.h * Math.exp(-r * r * 1.6) * smooth(2.2, 1.4, r);
      }
    }

    *buildDetail() {
      const n = DETAIL_N;
      const total = n * n;
      const seed = this.seed + 100;
      const size = n * DETAIL_CELL;
      const h = new Float32Array(total);
      const tone = new Float32Array(total);
      [[16, 0.1], [32, 0.055], [64, 0.03], [128, 0.017], [256, 0.009]].forEach(([p, a], i) => addNoise(
        h, n, p, a, seed + i
      ));
      for (const c of rollCraters(new Rng(seed + 10), size, 0.05, 0.9, 9, 2.2)) {
        stampCrater(h, n, DETAIL_CELL, c, tone);
      }
      yield 0.93;
      const data = new Float32Array(total * 4), shade = new Float32Array(total * 4);
      for (let j = 0; j < n; j++) {
        for (let i = 0, a = (j ? j - 1 : n - 1) * n, b = j * n, c = (j + 1 === n ? 0 : j + 1) * n; i < n; i++) {
          const l = i ? i - 1 : n - 1, r = i + 1 === n ? 0 : i + 1, k = (b + i) * 4;
          data[k] = (h[b + r] - h[b + l]) / (2 * DETAIL_CELL);
          data[k + 1] = (h[c + i] - h[a + i]) / (2 * DETAIL_CELL);
          data[k + 2] = h[b + i];
          data[k + 3] = sat(tone[b + i]);
        }
      }
      SLOPES.forEach((slope, s) => {
        const { rise } = sweepShadow(h, n, DETAIL_CELL, slope, false);
        for (let k = 0; k < total; k++) shade[k * 4 + s] = Math.max(rise[k], -8);
      });
      this.detail = { n, cell: DETAIL_CELL, height: h, data, shade, mips: mipChain(h, n) };
      yield 1;
    }

    // ---- consultas, iguais às do shader ---------------------------------------------------------------
    /** Altura da camada macro por B-spline cúbica uniforme. */
    macroHeight(x, z) {
      const { n, height: h } = this.macro;
      const px = x / MACRO_CELL;
      const pz = z / MACRO_CELL;
      const ix = Math.floor(px);
      const iz = Math.floor(pz);
      const u = px - ix;
      const v = pz - iz;
      const bu = basis(u), bv = basis(v);
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        const row = mod(iz + j - 1, n) * n;
        let line = 0;
        for (let i = 0; i < 4; i++) line += bu[i] * h[row + mod(ix + i - 1, n)];
        sum += bv[j] * line;
      }
      return sum;
    }

    detailHeight(x, z) { return bilinear(this.detail.height, DETAIL_N, 1, 0, x / DETAIL_CELL, z / DETAIL_CELL); }
    /** Quanto do relevo de detalhe aparece aqui (menor na zona de pouso e nas encostas). */
    amplitude(x, z) { return bilinear(this.macro.data, MACRO_N, 4, 2, x / MACRO_CELL, z / MACRO_CELL); }
    /** Altura do chão em metros. */
    height(x, z) { return this.macroHeight(x, z) + this.amplitude(x, z) * this.detailHeight(x, z); }

    /** Normal do chão, medida em um passo de `step` metros. */
    normal(x, z, step = 0.3) {
      const dx = (this.height(x + step, z) - this.height(x - step, z)) / (2 * step);
      const dz = (this.height(x, z + step) - this.height(x, z - step)) / (2 * step);
      const l = Math.hypot(dx, 1, dz);
      return [-dx / l, 1 / l, -dz / l];
    }

    /** Fração do disco do Sol visível de um ponto do mundo: 1 no sol, 0 na sombra do relevo. */
    sunlight(x, y, z) {
      const up = y - this.height(x, z);
      const { data, shade } = this.macro;
      const px = x / MACRO_CELL;
      const pz = z / MACRO_CELL;
      const over = up - bilinear(shade, MACRO_N, 2, 0, px, pz);
      const far = smooth(-1, 1, over / bilinear(shade, MACRO_N, 2, 1, px, pz));
      const local = this.sunSlope - bilinear(data, MACRO_N, 4, 0, px, pz);
      if (local <= 0) return 0;
      let s = 0;
      while (s < 2 && local > SLOPES[s + 1]) s++;
      const t = sat((local - SLOPES[s]) / (SLOPES[s + 1] - SLOPES[s]));
      const a = this.detail.shade;
      const qx = x / DETAIL_CELL;
      const qz = z / DETAIL_CELL;
      const rise = lerp(bilinear(a, DETAIL_N, 4, s, qx, qz), bilinear(a, DETAIL_N, 4, s + 1, qx, qz), t);
      return far * smooth(-0.03, 0.03, up - rise * this.amplitude(x, z));
    }

    /** Primeiro ponto do chão em uma reta, ou null. Passos longos, depois bissecção. */
    raycast(from, dir, max = 3000) {
      const at = d => [from[0] + dir[0] * d, from[1] + dir[1] * d, from[2] + dir[2] * d];
      const above = d => {
        const p = at(d);
        return p[1] - this.height(p[0], p[2]);
      };
      for (let d = 0, prev = 0; d < max;) {
        const gap = above(d);
        if (gap <= 0) {
          let a = prev, b = d;
          for (let i = 0; i < 24; i++) {
            const m = (a + b) / 2;
            if (above(m) > 0) {
              a = m;
            } else {
              b = m;
            }
          }
          return at(b);
        }
        prev = d;
        d += Math.max(0.1, gap * 0.4);
      }
      return null;
    }
  }

  function basis(t) {
    const s = 1 - t;
    return [
      s * s * s / 6,
      (3 * t * t * t - 6 * t * t + 4) / 6,
      (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6,
      t * t * t / 6,
    ];
  }

  /** Interpolação bilinear de um canal de um mapa que se repete; px e pz em amostras. */
  function bilinear(map, n, stride, channel, px, pz) {
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    const u = px - ix;
    const v = pz - iz;
    const x0 = mod(ix, n);
    const x1 = x0 + 1 === n ? 0 : x0 + 1;
    const a = mod(iz, n) * n;
    const b = (mod(iz, n) + 1 === n ? 0 : mod(iz, n) + 1) * n;
    const g = i => map[i * stride + channel], top = g(a + x0), bottom = g(b + x0);
    return lerp(top + (g(a + x1) - top) * u, bottom + (g(b + x1) - bottom) * u, v);
  }

  LUA.Terrain = Terrain;
  LUA.terrain = { MACRO_N, MACRO_CELL, DETAIL_N, DETAIL_CELL, SIZE, SLOPES, craterProfile, addNoise };
})();
