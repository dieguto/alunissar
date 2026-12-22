// PROTOTYPE - NOT FOR PRODUCTION
// Céu: por enquanto só o Sol e um disco no lugar da Terra.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl;
  const VS = `
#include <frame>
out vec3 vDir;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1.; vDir = uCamZ.xyz + p.x * uCamX.xyz + p.y * uCamY.xyz; gl_Position = vec4(p, 1., 1.); }`;
  const FS = `
#include <frame>
#include <output>
in vec3 vDir;
void main() {
  vec3 d = normalize(vDir); vec3 c = vec3(0);
  c += vec3(60.) * smoothstep(cos(.0052), cos(.0044), dot(d, uSun.xyz));
  c += vec3(.12, .25, .6) * smoothstep(cos(uEarth.w), cos(uEarth.w * .98), dot(d, uEarth.xyz));
  outColor = vec4(encode(c), 1.);
}`;
  class Sky {
    constructor(gl) { this.gl = gl; this.tri = G.fullscreen(gl); this.program = G.program(gl, 'sky', VS, FS); }
    /** Desenha o fundo onde não há nada na frente. */
    sky() { this.program.use(); this.tri.draw(); }
  }
  LUA.Sky = Sky;
})();
