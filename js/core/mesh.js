// PROTOTYPE - NOT FOR PRODUCTION
// Construtor de malhas. Tudo que se vê no jogo sai daqui, por código: caixas arredondadas, tornos,
// tubos, prismas e lofts, com material, decalque e osso por vértice. Não depende do WebGL.
//
//   const b = new LUA.MeshBuilder(BONES);
//   b.bone('body').paint({ color: '#d8d4c8', rough: 0.5 }).box(1, 0.4, 0.6, 0.05);
//   b.push().move(0, 1, 0).turnX(0.3).cylinder(0.1, 0.05, 0.4).pop();
//   const mesh = b.build();
//
// Vértice (44 bytes): posição 3f, normal 3f, uv 2f, cor 4ub (rgb em sRGB, a = brilho próprio),
// material 4ub (metal, rugosidade, papel amassado, tecido), ossos 4ub (osso A, osso B, peso de B, 0).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const { TAU, DEG, clamp, smooth } = LUA.math, V = LUA.v3, Q = LUA.quat, M4 = LUA.mat4;

  const byte = x => Math.max(0, Math.min(255, Math.round(x * 255)));
  /** '#rrggbb' ou [r, g, b] de 0 a 1 (sRGB) para bytes. */
  function rgb(c) {
    if (typeof c === 'string') { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
    return c.map(byte);
  }

  class MeshBuilder {
    /** @param {Array<{name: string}>} [bones] os mesmos ossos do Rig, para usar nomes em bone() e bend() */
    constructor(bones = [{ name: 'body' }]) {
      this.bones = new Map(bones.map((b, i) => [b.name, i]));
      this.floats = []; this.bytes = []; this.index = []; this.count = 0;
      this.stack = []; this.setMatrix(M4.id());
      this.joint = [0, 0, 0]; this.skin = null; this.rect = null;
      this.paint({ color: '#cccccc' });
    }

    // ---- estado: material, osso, decalque, transformação ------------------------------------------
    /**
     * Material das próximas peças. Tudo de 0 a 1.
     * @param {{color: string|number[], metal?: number, rough?: number, foil?: number, cloth?: number, glow?: number}} m
     *   foil amassa a superfície como manta térmica; cloth é trama de tecido; glow brilha sozinho
     */
    paint({ color, metal = 0, rough = 0.6, foil = 0, cloth = 0, glow = 0 }) {
      this.ink = [...rgb(color), byte(glow), byte(metal), byte(rough), byte(foil), byte(cloth)]; return this;
    }
    boneIndex(name) { const i = this.bones.get(name); if (i === undefined) throw new Error('osso inexistente: ' + name); return i; }
    /** As próximas peças seguem um osso só, como peça rígida. */
    bone(name) { const i = this.boneIndex(name); this.joint = [i, i, 0]; this.skin = null; return this; }
    /**
     * As próximas peças dobram suavemente entre dois ossos: o peso passa de `a` para `b` ao longo de
     * `axis`, numa faixa de `width` metros para cada lado da junta `at`.
     */
    bend(a, b, at, axis = [0, -1, 0], width = 0.05) {
      const ia = this.boneIndex(a), ib = this.boneIndex(b), n = V.norm(axis);
      this.skin = p => [ia, ib, smooth(-width, width, V.dot(V.sub(p, at), n))]; return this;
    }
    /** Decalque do atlas para as próximas peças; sem nome, volta ao liso. */
    decal(name) { this.rect = name ? LUA.atlas.rect(name) : null; return this; }

    setMatrix(m) {
      this.m = m;
      const [a, b, c, , d, e, f, , g, h, i] = m; // cofatores: normal certa mesmo com escala desigual
      this.n = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
      this.mirrored = a * this.n[0] + b * this.n[1] + c * this.n[2] < 0;
      return this;
    }
    push() { this.stack.push(this.m); return this; }
    pop() { return this.setMatrix(this.stack.pop()); }
    apply(m) { return this.setMatrix(M4.mul(this.m, m)); }
    move(x, y, z) { return this.apply(M4.trs([x, y, z])); }
    turn(q) { return this.apply(M4.trs([0, 0, 0], q)); }
    turnX(a) { return this.turn(Q.x(a)); }
    turnY(a) { return this.turn(Q.y(a)); }
    turnZ(a) { return this.turn(Q.z(a)); }
    /** Escala; use scale(-1, 1, 1) para espelhar (a ordem dos triângulos se corrige sozinha). */
    scale(x, y = x, z = x) { return this.apply(M4.trs([0, 0, 0], undefined, [x, y, z])); }

    // ---- vértices e faces ----------------------------------------------------------------------------
    /** Vértice com normal; u e v vão de 0 a 1 dentro do decalque. Devolve o índice. */
    vert(p, n, u = 0, v = 0) {
      const q = M4.point(this.m, p), k = this.n;
      const w = V.norm([k[0] * n[0] + k[3] * n[1] + k[6] * n[2], k[1] * n[0] + k[4] * n[1] + k[7] * n[2], k[2] * n[0] + k[5] * n[1] + k[8] * n[2]]);
      const s = this.mirrored ? -1 : 1, r = this.rect || (this.blank = this.blank || (([x, y, a, b]) => [x + a / 2, y + b / 2, 0, 0])(LUA.atlas.rect('blank')));
      this.floats.push(q[0], q[1], q[2], w[0] * s, w[1] * s, w[2] * s, r[0] + u * r[2], r[1] + v * r[3]);
      const j = this.skin ? this.skin(q) : this.joint;
      this.bytes.push(...this.ink, j[0], j[1], byte(j[2]), 0);
      return this.count++;
    }
    tri(a, b, c) { if (this.mirrored) this.index.push(a, c, b); else this.index.push(a, b, c); return this; }
    /** Face plana de quatro cantos em sentido anti-horário visto de fora. */
    quad(a, b, c, d) {
      const n = V.norm(V.cross(V.sub(b, a), V.sub(d, a)));
      const i = this.vert(a, n, 0, 1), j = this.vert(b, n, 1, 1), k = this.vert(c, n, 1, 0), l = this.vert(d, n, 0, 0);
      return this.tri(i, j, k).tri(i, k, l);
    }
    /** Placa retangular no plano XY, virada para +Z, centrada na origem. Boa para decalques. */
    plate(w, h) { return this.quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]); }

    // ---- sólidos -------------------------------------------------------------------------------------
    /** Caixa centrada na origem. `bevel` arredonda as quinas em `k` passos. */
    box(w, h, d, bevel = 0, k = 2) {
      const H = [w / 2, h / 2, d / 2], r = Math.min(bevel, H[0], H[1], H[2]), knots = H.map(half => {
        if (r <= 0) return [-half, half];
        const c = []; for (let j = 0; j <= k; j++) c.push(half - r + r * Math.tan(45 * DEG * j / k));
        const all = [...c.map(x => -x).reverse(), ...c]; return half - r < 1e-9 ? [...new Set(all)] : all;
      });
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
        const u = (a + 1) % 3, v = (a + 2) % 3, ku = knots[u], kv = knots[v], grid = [];
        for (const y of kv) for (const x of ku) {
          const c = [0, 0, 0]; c[a] = H[a] * s; c[u] = x; c[v] = y;
          const n = [0, 0, 0]; n[a] = s; let p = c;
          if (r > 0) { const inner = c.map((q, i) => clamp(q, r - H[i], H[i] - r)), out = V.norm(V.sub(c, inner)); p = V.mad(inner, out, r); n[0] = out[0]; n[1] = out[1]; n[2] = out[2]; }
          // no decalque: direita da imagem = direita da face vista de fora, topo = +Y (nas faces de lado)
          const flat = a === 0 ? [0.5 - s * p[2] / d, 0.5 - p[1] / h] : a === 2 ? [0.5 + s * p[0] / w, 0.5 - p[1] / h] : [0.5 + p[0] / w, 0.5 + s * p[2] / d];
          grid.push(this.vert(p, n, flat[0], flat[1]));
        }
        const nu = ku.length;
        for (let j = 0; j + 1 < kv.length; j++) for (let i = 0; i + 1 < nu; i++) {
          const q = j * nu + i, A = grid[q], B = grid[q + 1], C = grid[q + nu + 1], D = grid[q + nu];
          if (s > 0) this.tri(A, B, C).tri(A, C, D); else this.tri(A, C, B).tri(A, D, C);
        }
      }
      return this;
    }

    /**
     * Torno: gira o perfil [[raio, y], ...] em volta do eixo Y. Com o perfil subindo, a face é a de fora.
     * @param {{seg?: number, crease?: number, from?: number, to?: number}} [o] `crease` em graus: dobras maiores que isto ficam vivas
     */
    lathe(profile, { seg = 24, crease = 35, from = 0, to = TAU } = {}) {
      const P = profile.filter((p, i) => !i || Math.hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1]) > 1e-7);
      const N = []; for (let i = 0; i + 1 < P.length; i++) { const dr = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dr, dy); N.push([dy / l, -dr / l]); }
      const keep = Math.cos(crease * DEG), total = P.length - 1, rows = [];
      const mix = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      for (let i = 0; i < total; i++) {
        const soft = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] >= keep;
        rows.push([P[i], soft(N[i - 1], N[i]) ? mix(N[i - 1], N[i]) : N[i], i / total, P[i + 1], soft(N[i], N[i + 1]) ? mix(N[i], N[i + 1]) : N[i], (i + 1) / total]);
      }
      const ring = (p, n, v) => {
        const ids = [];
        for (let s = 0; s <= seg; s++) { const a = from + (to - from) * s / seg, c = Math.cos(a), z = Math.sin(a); ids.push(this.vert([p[0] * c, p[1], p[0] * z], [n[0] * c, n[1], n[0] * z], 1 - s / seg, 1 - v)); }
        return ids;
      };
      for (const [p0, n0, v0, p1, n1, v1] of rows) {
        const a = ring(p0, n0, v0), b = ring(p1, n1, v1);
        for (let s = 0; s < seg; s++) { if (p1[0] > 1e-9) this.tri(a[s], b[s], b[s + 1]); if (p0[0] > 1e-9) this.tri(a[s], b[s + 1], a[s + 1]); }
      }
      return this;
    }
    /** Cilindro ou cone de y = 0 a y = h, com raio r0 embaixo e r1 em cima. */
    cylinder(r0, r1, h, { seg = 20, open = false, bevel = 0 } = {}) {
      const b = Math.min(bevel, h / 2, r0 || bevel, r1 || bevel), k = 0.29289 * b, p = [];
      if (!open) p.push([0, 0]);
      if (b > 0) p.push([r0 - b, 0], [r0 - k, k], [r0, b], [r1, h - b], [r1 - k, h - k], [r1 - b, h]); else p.push([r0, 0], [r1, h]);
      if (!open) p.push([0, h]);
      return this.lathe(p, { seg, crease: 50 });
    }
    /** Esfera, ou uma fatia dela entre as latitudes `low` e `high` (graus). Achate com scale(). */
    sphere(r, { seg = 24, rings = 14, low = -90, high = 90 } = {}) {
      const p = []; for (let i = 0; i <= rings; i++) { const a = (low + (high - low) * i / rings) * DEG; p.push([Math.abs(Math.cos(a)) < 1e-9 ? 0 : r * Math.cos(a), r * Math.sin(a)]); }
      return this.lathe(p, { seg, crease: 180 });
    }
    /** Rosca em volta do eixo Y. */
    torus(R, r, { seg = 28, sides = 10 } = {}) {
      const p = []; for (let i = 0; i <= sides; i++) { const a = -Math.PI + TAU * i / sides; p.push([R + r * Math.cos(a), r * Math.sin(a)]); }
      return this.lathe(p, { seg, crease: 180 });
    }

    /**
     * Tubo ao longo de uma linha de pontos, sem torcer (transporte paralelo do referencial).
     * @param {number|((t: number) => number)} radius raio, ou função de t de 0 a 1
     */
    tube(points, radius, { seg = 10, caps = true, closed = false } = {}) {
      const n = points.length, R = typeof radius === 'function' ? radius : () => radius, loops = [];
      const tangent = i => V.norm(closed ? V.sub(points[(i + 1) % n], points[(i + n - 1) % n]) : V.sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]));
      let t = tangent(0), side = V.norm(V.reject(Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t));
      for (let i = 0; i < n + (closed ? 1 : 0); i++) {
        const next = tangent(i % n); side = V.norm(V.reject(Q.rotate(Q.between(t, next), side), next)); t = next;
        const up = V.cross(t, side), r = R(n > 1 ? i / (n - 1) : 0), ids = [];
        for (let s = 0; s <= seg; s++) { const a = TAU * s / seg, d = V.add(V.mul(side, Math.cos(a)), V.mul(up, Math.sin(a))); ids.push(this.vert(V.mad(points[i % n], d, r), d, s / seg, i / (n - 1))); }
        loops.push(ids);
      }
      for (let i = 0; i + 1 < loops.length; i++) for (let s = 0; s < seg; s++) { const a = loops[i], b = loops[i + 1]; this.tri(a[s], a[s + 1], b[s + 1]).tri(a[s], b[s + 1], b[s]); }
      if (caps && !closed) for (const end of [0, n - 1]) {
        const dir = V.mul(tangent(end), end ? 1 : -1), c = this.vert(points[end], dir), rim = [], from = loops[end];
        for (const id of from) { const o = id * 8; rim.push(this.raw(o, dir)); }
        for (let s = 0; s < seg; s++) if (end) this.tri(c, rim[s], rim[s + 1]); else this.tri(c, rim[s + 1], rim[s]);
      }
      return this;
    }
    /** Repete um vértice já transformado, com outra normal (tampas de tubo). */
    raw(o, dir) {
      const k = this.n, s = this.mirrored ? -1 : 1, w = V.norm([k[0] * dir[0] + k[3] * dir[1] + k[6] * dir[2], k[1] * dir[0] + k[4] * dir[1] + k[7] * dir[2], k[2] * dir[0] + k[5] * dir[1] + k[8] * dir[2]]);
      const f = this.floats, b = o / 8 * 12; this.floats.push(f[o], f[o + 1], f[o + 2], w[0] * s, w[1] * s, w[2] * s, f[o + 6], f[o + 7]);
      this.bytes.push(...this.bytes.slice(b, b + 12)); return this.count++;
    }
    /** Barra reta de a até b. */
    strut(a, b, r, { seg = 8 } = {}) { return this.tube([a, b], r, { seg }); }

    /** Prisma de base convexa [[x, z], ...] entre y0 e y1. `bevel` chanfra as bordas de cima e de baixo. */
    prism(poly, y0, y1, bevel = 0) {
      let area = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; });
      const P = area > 0 ? [...poly].reverse() : poly, n = P.length; // anti-horário visto de cima
      const out = P.map((p, i) => { const q = P[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; });
      const inset = b => P.map((p, i) => { const a = out[(i + n - 1) % n], c = out[i], d = 1 + a[0] * c[0] + a[1] * c[1]; return [p[0] - b * (a[0] + c[0]) / d, p[1] - b * (a[1] + c[1]) / d]; });
      const rows = bevel > 0 ? [[inset(bevel), y0], [P, y0 + bevel], [P, y1 - bevel], [inset(bevel), y1]] : [[P, y0], [P, y1]];
      for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < n; i++) {
        const [A, ya] = rows[r], [B, yb] = rows[r + 1], j = (i + 1) % n;
        this.quad([A[i][0], ya, A[i][1]], [A[j][0], ya, A[j][1]], [B[j][0], yb, B[j][1]], [B[i][0], yb, B[i][1]]);
      }
      for (const [ring, y, up] of [[rows[0][0], y0, -1], [rows[rows.length - 1][0], y1, 1]]) {
        const ids = ring.map(p => this.vert([p[0], y, p[1]], [0, up, 0]));
        for (let i = 1; i + 1 < n; i++) if (up > 0) this.tri(ids[0], ids[i], ids[i + 1]); else this.tri(ids[0], ids[i + 1], ids[i]);
      }
      return this;
    }

    /**
     * Loft: pele lisa passando por anéis fechados com o mesmo número de pontos. As normais saem da
     * própria malha e o lado de fora é descoberto sozinho.
     * @param {number[][][]} rings lista de anéis, cada um uma lista de pontos [x, y, z]
     */
    loft(rings, { capStart = true, capEnd = true } = {}) {
      const R = rings.length, n = rings[0].length, at = (r, i) => rings[clamp(r, 0, R - 1)][(i + n) % n];
      const center = r => V.mul(rings[r].reduce(V.add), 1 / n), normals = []; let sign = 0;
      for (let r = 0; r < R; r++) { const c = center(r); normals.push(rings[r].map((p, i) => { const k = V.norm(V.cross(V.sub(at(r, i + 1), at(r, i - 1)), V.sub(at(r + 1, i), at(r - 1, i)))); sign += V.dot(k, V.sub(p, c)); return k; })); }
      const s = sign < 0 ? -1 : 1, ids = rings.map((ring, r) => Array.from({ length: n + 1 }, (_, i) => this.vert(ring[i % n], V.mul(normals[r][i % n], s), i / n, r / (R - 1))));
      const face = (a, b, c) => s > 0 ? this.tri(a, b, c) : this.tri(a, c, b);
      for (let r = 0; r + 1 < R; r++) for (let i = 0; i < n; i++) { face(ids[r][i], ids[r][i + 1], ids[r + 1][i + 1]); face(ids[r][i], ids[r + 1][i + 1], ids[r + 1][i]); }
      for (const [on, r, inner] of [[capStart, 0, 1], [capEnd, R - 1, R - 2]]) {
        if (!on) continue;
        const c = center(r), dir = V.norm(V.sub(c, center(inner))), mid = this.vert(c, dir), rim = rings[r].map(p => this.vert(p, dir));
        for (let i = 0; i < n; i++) if (r) face(mid, rim[i], rim[(i + 1) % n]); else face(mid, rim[(i + 1) % n], rim[i]);
      }
      return this;
    }
    /** Anel para loft: superelipse deitada no plano XZ. n = 2 é elipse; maior fica mais quadrado. */
    static ring(x, y, z, rx, rz, { n = 2, seg = 24 } = {}) {
      return Array.from({ length: seg }, (_, i) => { const a = TAU * i / seg, c = Math.cos(a), s = Math.sin(a); return [x + rx * Math.sign(c) * Math.abs(c) ** (2 / n), y, z + rz * Math.sign(s) * Math.abs(s) ** (2 / n)]; });
    }

    /** Buffers prontos para a placa. @returns {{data: ArrayBuffer, index: Uint16Array|Uint32Array, count: number, triangles: number}} */
    build() {
      const data = new ArrayBuffer(this.count * 44), f = new Float32Array(data), u = new Uint8Array(data);
      for (let i = 0; i < this.count; i++) { for (let k = 0; k < 8; k++) f[i * 11 + k] = this.floats[i * 8 + k]; for (let k = 0; k < 12; k++) u[i * 44 + 32 + k] = this.bytes[i * 12 + k]; }
      const index = this.count > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index);
      return { data, index, count: this.count, triangles: index.length / 3 };
    }
  }
  LUA.MeshBuilder = MeshBuilder;
})();
