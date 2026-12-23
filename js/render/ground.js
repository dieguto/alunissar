// PROTOTYPE - NOT FOR PRODUCTION
// Desenha o chão: anéis quadrados de malha em volta da câmera, cada um com o dobro do espaçamento do
// anterior (geometry clipmap). O vertex shader lê a altura da textura; na beirada de cada anel os
// vértices ímpares escorregam para cima dos pares, então um anel termina igual ao próximo e não há fenda.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, T = LUA.terrain;
  const HALF = 64, HOLE = 30, BASE = 0.15, LEVELS = 11, MICRO_RANGE = 1.2, MARKS = 14;

  const VS = `
#include <frame>
#include <ground>
#include <groundHeight>
layout(location = 0) in vec2 aCell;
uniform vec3 uRing; // centro do anel no mundo, espaçamento
out vec3 vRel;
void main() {
  float s = uRing.z;
  vec2 xz = uRing.xy + aCell * s, away = abs(xz - uEye.xz) / s;
  float m = clamp((max(away.x, away.y) - 46.) / 16., 0., 1.);
  xz -= fract(aCell * .5) * 2. * s * m;
  vRel = vec3(xz.x - uEye.x, groundHeight(xz, log2(s * (1. + m) / DETAIL_CELL)) - uEye.y, xz.y - uEye.z);
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
}`;

  const FS = `
#include <frame>
#include <ground>
#include <shadow>
#include <light>
#include <output>
in vec3 vRel;
uniform sampler2D uNoise, uTrackNear, uTrackFar;
uniform vec4 uTrackWin[2]; // centro da janela no mundo, 1 / largura, tamanho do texel
uniform vec4 uMark[${MARKS}], uMarkColor[${MARKS}]; // x, z, raio, tipo · rgba
uniform int uMarks;

vec4 tracks(vec2 xz, out vec2 grad) {
  vec2 a = (xz - uTrackWin[0].xy) * uTrackWin[0].z, b = (xz - uTrackWin[1].xy) * uTrackWin[1].z;
  float ea = max(abs(a.x), abs(a.y)), eb = max(abs(b.x), abs(b.y));
  grad = vec2(0);
  if (eb > .495) return vec4(0);
  const vec2 lift = vec2(-.026, .015); // fundo da pegada, montinho em volta (m)
  vec2 e = vec2(uTrackWin[1].w * uTrackWin[1].z, 0);
  vec4 c = texture(uTrackFar, b + .5);
  float h = dot(c.rg, lift);
  grad = vec2(dot(texture(uTrackFar, b + .5 + e.xy).rg, lift) - h, dot(texture(uTrackFar, b + .5 + e.yx).rg, lift)
      - h) / uTrackWin[1].w;
  float fade = smoothstep(.495, .4, eb);
  c *= fade;
  grad *= fade;
  if (ea < .495) {
    e = vec2(uTrackWin[0].w * uTrackWin[0].z, 0);
    vec4 n = texture(uTrackNear, a + .5);
    h = dot(n.rg, lift);
    vec2 g = vec2(dot(texture(uTrackNear, a + .5 + e.xy).rg, lift) - h,
        dot(texture(uTrackNear, a + .5 + e.yx).rg, lift) - h) / uTrackWin[0].w;
    float k = smoothstep(.495, .42, ea);
    c = mix(c, n, k);
    grad = mix(grad, g, k);
  }
  return c;
}

/** Grãos e pedrinhas: um ladrilho de 2,1 m lido em três escalas e ângulos, para a repetição não aparecer. */
vec2 micro(vec2 xz, out vec4 look) {
  const mat2 R1 = mat2(.8, .6, -.6, .8), R2 = mat2(.28, -.96, .96, .28);
  vec4 a = texture(uNoise, xz / 2.1), b = texture(uNoise, R1 * xz / .53), c = texture(uNoise, R2 * xz / 11.3);
  look = vec4(a.b, b.b, c.b, max(a.a, b.a * .6));
  return ((a.xy - .5) + (b.xy - .5) * R1 * .5 + (c.xy - .5) * R2 * .45) * .72 * ${(2 * MICRO_RANGE).toFixed(2)};
}

void main() {
  vec2 xz = vRel.xz + uEye.xz;
  float dist = length(vRel);
  vec4 big = texture(uMacroG, macroUv(xz)), small = texture(uDetailG, detailUv(xz)), look;
  vec2 press;
  vec4 mark = tracks(xz, press);
  vec2 grain = micro(xz, look);
  vec2 grad = big.xy + small.xy * big.z + grain * mix(1., .35, mark.r) + press;
  vec3 n = normalize(vec3(-grad.x, 1., -grad.y)), v = -vRel / dist;
  float tone = clamp(big.a + small.a * .5 + (look.r + look.b - 1.) * .3, 0., 1.3);
  vec3 albedo = mix(vec3(.088, .085, .081), vec3(.182, .176, .167), tone) * (1. + look.a * .35) * (1. - .33 * mark.b)
      * (1. + .55 * mark.a);
  float lit = reliefLight(xz, 0., big, .02 + dist * uCamY.w * 2.) * objectShadow(vRel + vec3(0, .02, 0));
  // o grão tem penumbra própria: sem degrau
  float facing = dot(n, uSun.xyz), mu0 = .5 * (facing + sqrt(facing * facing + .0016));
  vec3 color = albedo * (sunlight() * (lit * regolith(mu0, max(dot(n, v), 0.), dot(uSun.xyz, v)))
      + uFill.rgb * (.6 + .4 * n.y) + lamps(vRel, n, v, 1.));
  for (int i = 0; i < uMarks; i++) {
    vec2 off = xz - uMark[i].xy;
    float d = length(off), size = uMark[i].z, w = max(fwidth(d) * 1.1, size * .012);
    // o traço tem pelo menos um pixel. Na crista de um morro distante um pixel cobre dezenas de metros: ali não há traço
    float ink = smoothstep(w * 1.6, w * .6, abs(d - size)) * smoothstep(size * 4., size * 1.5, w);
    // tipos pares, menos o 0: aro tracejado que gira · 1 e 2: miolo fraco · 3 e 4: só um brilho rente ao aro
    float kind = floor(uMark[i].w), left = uMark[i].w - kind;
    if (kind > 1. && mod(kind, 2.) < .5) ink *= smoothstep(-.1, .1, sin(atan(off.y, off.x) * 12. + uEye.w * 1.5));
    if (kind > 2.5) ink = max(ink, .26 * smoothstep(size - 2.2, size, d) * step(d, size));
    else if (kind > .5) ink = max(ink, .16 * smoothstep(size, size * .2, d));
    // a parte quebrada do tipo é o relógio da base trancada: um segundo aro, grosso, que se desfaz a partir do norte
    float turn = atan(off.x, off.y) / 6.28319 + .5;
    if (left > 0.) ink = max(ink, smoothstep(.32, .22, abs(d - size + .62)) * step(turn, left));
    color = mix(color, uMarkColor[i].rgb, ink * uMarkColor[i].a);
  }
  outColor = vec4(encode(color), 1.);
}`;

  /** Ladrilho de pó e pedrinhas: inclinação em RG, altura em B, pedra em A. */
  function microTile(seed) {
    const n = 512;
    const size = 2.1;
    const cell = size / n;
    const h = new Float32Array(n * n);
    const stone = new Float32Array(n * n);
    const out = new Uint8Array(n * n * 4);
    const rng = new LUA.math.Rng(seed);
    [[8, 0.011], [16, 0.0065], [32, 0.0036], [64, 0.0021], [128, 0.0011]].forEach(([p, a], i) => T.addNoise(
      h, n, p, a, seed + 1 + i
    ));
    for (let k = 0; k < 700; k++) {
      const r = 0.004 / Math.sqrt(Math.max(rng.next(), 0.025));
      const cx = rng.next() * n;
      const cz = rng.next() * n;
      const reach = Math.ceil(r / cell);
      const squash = rng.range(0.5, 0.9);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
        const x = Math.round(cx) + i, z = Math.round(cz) + j, d = Math.hypot(x - cx, z - cz) * cell / r;
        if (d >= 1) continue;
        const q = (z & n - 1) * n + (x & n - 1);
        h[q] = Math.max(h[q], h[q] * 0.3 + r * squash * Math.sqrt(1 - d * d));
        stone[q] = 1;
      }
    }
    let lo = 1e9, hi = -1e9;
    for (const x of h) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    const pack = g => Math.max(0, Math.min(255, Math.round((g / (2 * MICRO_RANGE) + 0.5) * 255)));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const at = (x, z) => h[(z & n - 1) * n + (x & n - 1)], k = (j * n + i) * 4;
      out[k] = pack((at(i + 1, j) - at(i - 1, j)) / (2 * cell));
      out[k + 1] = pack((at(i, j + 1) - at(i, j - 1)) / (2 * cell));
      out[k + 2] = (at(i, j) - lo) / (hi - lo) * 255;
      out[k + 3] = stone[j * n + i] * 255;
    }
    return { n, out };
  }

  G.source('ground', VS, FS);

  class Ground {
    /** @param {WebGL2RenderingContext} gl @param {LUA.Terrain} terrain já construído */
    constructor(gl, terrain) {
      this.gl = gl;
      this.terrain = terrain;
      const U = G.UNITS;
      const { macro, detail } = terrain;
      const mips = gl.hdr;
      const repeat = { wrap: 'repeat' };
      const map = (unit, o) => G.bind(gl, unit, G.texture(gl, { ...repeat, ...o }));
      map(U.uMacroH, { format: 'R32F', w: macro.n, h: macro.n, source: macro.height, filter: 'nearest' });
      map(U.uMacroG, { format: 'RGBA16F', w: macro.n, h: macro.n, source: macro.data, mips, aniso: mips });
      map(U.uMacroS, { format: 'RG16F', w: macro.n, h: macro.n, source: macro.shade, mips });
      map(U.uDetailH, {
        format: 'R32F',
        w: detail.n,
        h: detail.n,
        source: detail.height,
        mips: detail.mips,
        filter: 'nearest',
      });
      map(U.uDetailG, { format: 'RGBA16F', w: detail.n, h: detail.n, source: detail.data, mips, aniso: mips });
      map(U.uDetailS, { format: 'RGBA16F', w: detail.n, h: detail.n, source: detail.shade, mips, aniso: mips });
      const tile = microTile(terrain.seed + 200);
      map(U.uNoise, { format: 'RGBA8', w: tile.n, h: tile.n, source: tile.out, mips: true, aniso: true });
      for (const u of [U.uTrackNear, U.uTrackFar]) map(u, { format: 'RGBA8', w: 1, h: 1, source: new Uint8Array(4) });
      this.program = G.program(gl, 'ground');
      this.buildGrid();
      this.marks = new Float32Array(MARKS * 4);
      this.markColors = new Float32Array(MARKS * 4);
      // sem pegadas: janelas do tamanho do mundo, vazias
      this.trackWindows = new Float32Array([0, 0, 1e-9, 1, 0, 0, 1e-9, 1]);
    }

    buildGrid() {
      const n = HALF * 2;
      const verts = new Float32Array((n + 1) * (n + 1) * 2);
      const full = [];
      const ring = [];
      for (let j = 0, k = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          verts[k++] = i - HALF;
          verts[k++] = j - HALF;
        }
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        const quad = [a, a + n + 1, a + n + 2, a, a + n + 2, a + 1];
        const out = Math.max(Math.abs(i + 0.5 - HALF), Math.abs(j + 0.5 - HALF)) > HOLE;
        full.push(...quad);
        if (out) ring.push(...quad);
      }
      const gl = this.gl;
      this.full = G.mesh(gl, { verts, layout: [2], index: new Uint16Array(full) });
      this.ring = G.mesh(gl, { verts, layout: [2], index: new Uint16Array(ring) });
    }

    opaque(scene) {
      const { gl, program: p } = this, [ex, , ez] = scene.camera.eye;
      p.use();
      const marks = scene.marks || [];
      const ink = 1 / scene.look.exposure; // a marca é desenho de painel: brilha igual no claro e no escuro
      marks.slice(0, MARKS).forEach((m, i) => {
        this.marks.set([m.x, m.z, m.r, m.kind || 0], i * 4);
        this.markColors.set([m.color[0] * ink, m.color[1] * ink, m.color[2] * ink, m.color[3]], i * 4);
      });
      gl.uniform1i(p.u.uMarks, Math.min(marks.length, MARKS));
      if (marks.length) {
        gl.uniform4fv(p.u.uMark, this.marks);
        gl.uniform4fv(p.u.uMarkColor, this.markColors);
      }
      gl.uniform4fv(p.u.uTrackWin, this.trackWindows);
      for (let l = 0; l < LEVELS; l++) {
        const s = BASE * 2 ** l, step = 2 * s;
        gl.uniform3f(p.u.uRing, Math.round(ex / step) * step, Math.round(ez / step) * step, s);
        (l ? this.ring : this.full).draw();
      }
    }
  }

  LUA.Ground = Ground;
})();
