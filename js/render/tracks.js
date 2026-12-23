// PROTOTYPE - NOT FOR PRODUCTION
// Marcas no pó. Lá não há vento: pegada feita, pegada fica. Cada marca é um carimbo desenhado por conta em
// duas texturas que acompanham a câmera, uma fina de 20 m e outra grossa de 128 m; o shader do chão lê as
// duas e afunda, ergue a bordinha e escurece. A lista completa mora na memória: quando a janela anda, os
// carimbos daquele pedaço são desenhados de novo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, { mod, wrapDelta } = LUA.math;
  const MAX = 24000, CELL = 16; // marcas na memória, e metros de cada célula que as organiza
  const WINDOWS = [{ n: 2048, texel: 0.01 }, { n: 1024, texel: 0.125 }];
  /** Tipos de carimbo: meia largura e meio comprimento em metros. */
  const KINDS = {
    boot: [0, 0.13, 0.235],
    paw: [1, 0.075, 0.075],
    pad: [2, 0.62, 0.62],
    blast: [3, 11, 11],
    crater: [4, 1, 1],
    hole: [1, 0.06, 0.06],
    tread: [5, 0.16, 0.42],
  };
  /** Pegadas e trilhas somem quando a memória enche; as marcas de pouso ficam. */
  const passing = id => id <= KINDS.paw[0] || id === KINDS.tread[0];
  const BATCH = 4096; // carimbos por desenho

  const VS = `
// x, z, yaw, tipo · meia largura, meio comprimento, força
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aAt;
layout(location = 2) in vec3 aShape;
uniform vec4 uWin;
out vec2 vLocal;
flat out vec2 vKind;
void main() {
  vec2 half_ = max(aShape.xy, vec2(uWin.w * 1.3));
  float thin = (aShape.x * aShape.y) / (half_.x * half_.y), c = cos(aAt.z), s = sin(aAt.z);
  vec2 p = aCorner * half_;
  vLocal = aCorner;
  vKind = vec2(aAt.w, aShape.z * thin);
  // +y do carimbo é a frente do pé (-Z girado por yaw)
  vec2 xz = aAt.xy + vec2(p.x * c - p.y * s, -p.x * s - p.y * c);
  gl_Position = vec4((xz - uWin.xy) * uWin.z * 2., 0., 1.);
}`;
  const FS = `
in vec2 vLocal;
flat in vec2 vKind;
out vec4 outColor;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // fundo, montinho, escuro, claro
  int kind = int(vKind.x + .5);
  float k = vKind.y, r = length(vLocal);
  vec4 c = vec4(0);
  if (kind == 0) { // sola canelada: planta larga e salto, com nove travessas
    vec2 p = vLocal * vec2(1.62, 1.33);
    float ball = length((p - vec2(0, .42)) / vec2(1.02, .62)), heel = length((p - vec2(0, -.58)) / vec2(.86, .45));
    float waist = max(abs(p.x) / .8, abs(p.y + .1) / .5), d = min(min(ball, heel), waist);
    float in_ = smoothstep(1.06, .88, d);
    float bars = smoothstep(.25, .6, abs(fract(p.y * 4.3) - .5) * 2.);
    c = vec4(in_ * mix(.62, 1., bars), smoothstep(1.55, 1.05, d) * (1. - in_) * .4, in_ * mix(.4, .7, bars),
        smoothstep(1.7, 1.15, d) * .22 * (1. - in_));
  } else if (kind == 1) {
    float in_ = smoothstep(.72, .5, r);
    c = vec4(in_ * .7, smoothstep(1., .6, r) * (1. - in_) * .45, in_ * .55, smoothstep(1., .7, r) * .15);
  } else if (kind == 2) {
    float in_ = smoothstep(.79, .75, r);
    c = vec4(in_ * .9, smoothstep(1., .82, r) * (1. - in_), in_ * .45, 0.);
  } else if (kind == 3) { // o jato varre os grãos soltos e deixa raios claros em volta
    float a = atan(vLocal.y, vLocal.x);
    float rays = noise(vec2(a * 9., r * 2.)) * .6 + noise(vec2(a * 27. + 40., r * 3.)) * .4;
    c = vec4(smoothstep(.16, .0, r) * .5, 0., smoothstep(.13, .02, r) * .7,
        smoothstep(1., .25, r) * (.3 + .9 * rays * rays) * .85);
  } else if (kind == 5) { // a malha da roda do jipe, com as garras em V: afunda pouco e deixa uma beirada
    float x = abs(vLocal.x), in_ = smoothstep(.76, .66, x);
    float claw = smoothstep(.15, .55, abs(fract(vLocal.y * 5. + x * 1.1) - .5) * 2.);
    c = vec4(in_ * mix(.4, .85, claw), smoothstep(1., .8, x) * (1. - in_) * .5, in_ * mix(.3, .65, claw),
        smoothstep(1., .75, x) * .2 * (1. - in_));
  } else {
    float in_ = smoothstep(.7, .25, r);
    c = vec4(in_, smoothstep(1., .72, r) * smoothstep(.5, .72, r), in_ * .5, smoothstep(1., .3, r) * .6);
  }
  outColor = c * k;
}`;

  G.source('track', VS, FS);

  class Tracks {
    /**
     * @param {WebGL2RenderingContext} gl
     * @param {LUA.Ground} ground quem lê as texturas
     * @param {number} size volta do mundo (m)
     */
    constructor(gl, ground, size) {
      this.gl = gl;
      this.ground = ground;
      this.size = size;
      this.program = G.program(gl, 'track');
      this.list = [];
      this.cells = new Map();
      this.fresh = [];
      this.data = new Float32Array(BATCH * 7);
      this.mesh = G.mesh(gl, {
        verts: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        layout: [2],
        mode: gl.TRIANGLE_STRIP,
        instances: { layout: [4, 3], max: BATCH },
      });
      this.windows = WINDOWS.map((w, i) => ({
        ...w,
        wide: w.n * w.texel,
        target: G.target(gl, w.n, w.n, { format: 'RGBA8', mips: true, aniso: true }),
        at: null,
        unit: i ? G.UNITS.uTrackFar : G.UNITS.uTrackNear,
        slot: i * 4,
      }));
      for (const w of this.windows) G.bind(gl, w.unit, w.target.tex);
    }

    /**
     * Carimba o chão.
     * @param {string} kind nome em KINDS
     * @param {number} x
     * @param {number} z
     * @param {number} yaw
     * @param {number} [strength] de 0 a 1
     * @param {number} [scale]
     */
    stamp(kind, x, z, yaw = 0, strength = 1, scale = 1) {
      const [id, w, l] = KINDS[kind], s = [x, z, yaw, id, w * scale, l * scale, strength];
      if (this.list.length >= MAX) this.forget();
      this.list.push(s);
      this.fresh.push(s);
      this.file(s);
    }

    /** Células que um quadrado de meio lado `half` em volta de (x, z) toca. */
    around(x, z, half) {
      const n = this.size / CELL, keys = [];
      for (let j = Math.floor((z - half) / CELL); j <= Math.floor((z + half) / CELL); j++) {
        for (let i = Math.floor((x - half) / CELL); i <= Math.floor((x + half) / CELL); i++) {
          keys.push(mod(i, n) * 65536 + mod(j, n));
        }
      }
      return keys;
    }

    /** Anota o carimbo nas células que ele toca, para achar depressa o que redesenhar. */
    file(s) {
      for (const k of this.around(s[0], s[1], Math.max(s[4], s[5]))) {
        if (!this.cells.has(k)) this.cells.set(k, []);
        this.cells.get(k).push(s);
      }
    }

    /** Memória cheia: some o quarto mais antigo do que é passagem. As marcas de pouso ficam. */
    forget() {
      let extra = MAX / 4;
      this.list = this.list.filter(s => !passing(s[3]) || --extra < 0);
      this.cells.clear();
      for (const s of this.list) this.file(s);
    }

    /** Alisa a Lua inteira. */
    clear() {
      this.list = [];
      this.fresh = [];
      this.cells.clear();
      for (const w of this.windows) w.at = null;
    }

    /** Carimbos que tocam a janela centrada em (x, z). */
    inside(x, z, half) {
      const seen = new Set();
      for (const k of this.around(x, z, half)) for (const s of this.cells.get(k) || []) seen.add(s);
      return [...seen];
    }

    paint(w, list) {
      const { gl, program: p, data, mesh, size } = this;
      if (!list.length) return;
      p.use();
      gl.uniform4f(p.u.uWin, w.at[0], w.at[1], 1 / w.wide, w.texel);
      for (let from = 0; from < list.length; from += BATCH) {
        const part = list.slice(from, from + BATCH);
        part.forEach((s, i) => {
          data.set(s, i * 7);
          data[i * 7] = w.at[0] + wrapDelta(w.at[0], s[0], size);
          data[i * 7 + 1] = w.at[1] + wrapDelta(w.at[1], s[1], size);
        });
        mesh.update(data, 0, part.length * 7);
        mesh.draw(part.length);
      }
    }

    prepare(scene) {
      const { gl } = this, [fx, , fz] = scene.focus;
      let drew = false;
      const begin = w => {
        if (!drew) {
          gl.disable(gl.DEPTH_TEST);
          gl.disable(gl.CULL_FACE);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          drew = true;
        }
        w.target.use();
      };
      for (const w of this.windows) {
        const moved = !w.at || Math.max(Math.abs(fx - w.at[0]), Math.abs(fz - w.at[1])) > w.wide * 0.2;
        if (moved) {
          const snap = w.texel * 16;
          w.at = [Math.round(fx / snap) * snap, Math.round(fz / snap) * snap];
          begin(w);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          this.paint(w, this.inside(w.at[0], w.at[1], w.wide / 2));
          w.target.mipmap();
          this.ground.trackWindows.set([w.at[0], w.at[1], 1 / w.wide, w.texel], w.slot);
        } else if (this.fresh.length) {
          begin(w);
          this.paint(w, this.fresh);
          w.target.mipmap();
        }
      }
      this.fresh = [];
      if (drew) {
        gl.blendEquation(gl.FUNC_ADD);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }
    }
  }

  LUA.Tracks = Tracks;
})();
