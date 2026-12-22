// PROTOTYPE - NOT FOR PRODUCTION
// Depois da cena: brilho que vaza do Sol, das lanternas e do motor (desfoque em pirâmide), exposição,
// curva de filme, escurecimento das bordas e um pouco de grão.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, LEVELS = 6;
  const VS = '#include <fullscreen>';

  const BRIGHT = `
#include <decode>
in vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep; out vec4 outColor;
void main() {
  vec3 sum = vec3(0); // média que segura pontos isolados muito claros, para o brilho não piscar
  float total = 0.;
  for (int i = 0; i < 4; i++) { vec3 c = decode(texture(uFrom, vUv + (vec2(i & 1, i >> 1) - .5) * 2. * uStep).rgb); c = min(max(c - 1.1, 0.), 60.); float w = 1. / (1. + max(c.r, max(c.g, c.b))); sum += c * w; total += w; }
  outColor = vec4(sum / total, 1.);
}`;
  const DOWN = `
in vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep; out vec4 outColor;
void main() { outColor = (texture(uFrom, vUv) * 4. + texture(uFrom, vUv + uStep) + texture(uFrom, vUv - uStep) + texture(uFrom, vUv + vec2(uStep.x, -uStep.y)) + texture(uFrom, vUv + vec2(-uStep.x, uStep.y))) / 8.; }`;
  const UP = `
in vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep; uniform float uGain; out vec4 outColor;
void main() {
  vec4 s = texture(uFrom, vUv + vec2(-2. * uStep.x, 0)) + texture(uFrom, vUv + vec2(2. * uStep.x, 0)) + texture(uFrom, vUv + vec2(0, 2. * uStep.y)) + texture(uFrom, vUv - vec2(0, 2. * uStep.y));
  s += 2. * (texture(uFrom, vUv + uStep) + texture(uFrom, vUv - uStep) + texture(uFrom, vUv + vec2(uStep.x, -uStep.y)) + texture(uFrom, vUv + vec2(-uStep.x, uStep.y)));
  outColor = vec4(s.rgb / 12. * uGain, 1.);
}`;
  const FINAL = `
#include <decode>
in vec2 vUv; uniform sampler2D uScene, uBloom; uniform vec4 uLook; // exposição, brilho, grão, escurecimento geral
uniform vec4 uCross; // cruzes da câmera Hasselblad: largura, altura, espessura em pixels, força
uniform vec4 uFrost; // gelo no visor: quantidade, proporção da tela
uniform float uTime; out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
/** Curva de filme (ajuste de Narkowicz para a ACES): sombra funda, claro que satura devagar. */
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec3 c = decode(texture(uScene, vUv).rgb) + texture(uBloom, vUv).rgb * uLook.y;
  vec2 p = (vUv - .5) * vec2(uFrost.y, 1.); float r2 = dot(p, p);
  if (uFrost.x > .001) { // cristais que crescem das bordas para o centro
    float vein = noise(p * 14.) * .5 + noise(p * 37.) * .3 + abs(noise(p * 90.) - .5) * .5, edge = smoothstep(1.05 - uFrost.x * 1.05, 1.35 - uFrost.x, sqrt(r2) * 1.15 + vein * .45);
    c = mix(c, vec3(.55, .68, .8) * (.35 + .5 * vein), edge * .9);
  }
  c = film(c * uLook.x * (1. - .28 * smoothstep(.12, .95, r2)));
  c = pow(c, vec3(1. / 2.2));
  if (uCross.w > 0.) { vec2 px = vUv * uCross.xy, cell = uCross.xx / 5., q = abs(mod(px - uCross.xy * .5 + cell * .5, cell) - cell * .5); if (min(q.x, q.y) < uCross.z && max(q.x, q.y) < uCross.z * 11.) c *= 1. - uCross.w; }
  c += (hash(gl_FragCoord.xy + fract(uTime) * 311.) - .5) * uLook.z;
  outColor = vec4(c * uLook.w, 1.);
}`;

  class Post {
    constructor(gl) {
      this.gl = gl; this.tri = G.fullscreen(gl); this.levels = [];
      this.bright = G.program(gl, 'bright', VS, BRIGHT); this.down = G.program(gl, 'down', VS, DOWN); this.up = G.program(gl, 'up', VS, UP); this.final = G.program(gl, 'final', VS, FINAL);
    }
    resize(w, h) {
      for (const t of this.levels) t.free();
      this.levels = []; for (let i = 0; i < LEVELS; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.levels.push(G.target(this.gl, w, h)); }
    }
    /** @param {WebGLTexture} scene cena resolvida @param {object} look exposure, bloom, grain, fade, frost, cross, time */
    draw(scene, look, width, height) {
      const { gl, levels: L } = this, unit = 12;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      const pass = (p, from, to, sx, sy) => { to.use(); p.use(); G.bind(gl, unit, from); gl.uniform2f(p.u.uStep, sx, sy); this.tri.draw(); };
      pass(this.bright, scene, L[0], 0.5 / L[0].w, 0.5 / L[0].h);
      for (let i = 1; i < LEVELS; i++) pass(this.down, L[i - 1].tex, L[i], 0.5 / L[i].w, 0.5 / L[i].h);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.up.use();
      for (let i = LEVELS - 1; i > 0; i--) { gl.uniform1f(this.up.u.uGain, 0.85); pass(this.up, L[i].tex, L[i - 1], 0.5 / L[i].w, 0.5 / L[i].h); }
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height);
      const p = this.final; p.use(); G.bind(gl, p.unit.uScene, scene); G.bind(gl, p.unit.uBloom, L[0].tex);
      gl.uniform4f(p.u.uLook, look.exposure, look.bloom, look.grain, look.fade); gl.uniform4f(p.u.uCross, width, height, Math.max(1, height / 900), look.cross); gl.uniform4f(p.u.uFrost, look.frost, width / height, 0, 0); gl.uniform1f(p.u.uTime, look.time);
      this.tri.draw();
    }
  }
  LUA.Post = Post;
})();
