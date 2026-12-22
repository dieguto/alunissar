// PROTOTYPE - NOT FOR PRODUCTION
// Chama do motor e dos jatos de atitude. No vácuo o gás se abre logo que sai e quase não se vê: um cone fraco,
// rosado perto do bocal e azulado depois. Soma luz, não cobre nada.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, V = LUA.v3, SEG = 24, RINGS = 12, MAX = 20;
  const VS = `
#include <frame>
// origem, força · direção, sorteio · raio, abertura, comprimento, tipo
layout(location = 0) in vec2 aCell;
layout(location = 1) in vec4 aAt;
layout(location = 2) in vec4 aDir;
layout(location = 3) in vec4 aSize;
out vec3 vRel, vNormal;
out vec3 vInfo;
void main() {
  vec3 d = aDir.xyz, x = normalize(cross(d, abs(d.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), y = cross(d, x);
  float t = aCell.y, a = aCell.x * 6.2831853, r = aSize.x + aSize.y * sqrt(t);
  vec3 n = x * cos(a) + y * sin(a);
  vRel = aAt.xyz + d * t * aSize.z + n * r;
  // perpendicular ao cone que se abre, para a borda sumir de qualquer ângulo
  vNormal = n - d * (aSize.y * .5 / sqrt(max(t, .02)) / aSize.z);
  vInfo = vec3(t, aAt.w, aSize.w);
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
}`;
  const FS = `
#include <frame>
#include <output>
in vec3 vRel, vNormal, vInfo;
void main() {
  float t = vInfo.x, k = vInfo.y, body = pow(abs(dot(normalize(vNormal), normalize(vRel))), 1.6);
  float flicker = .9 + .1 * sin(uEye.w * 61. + t * 9.);
  vec3 engine = mix(vec3(1.7, .78, .42), vec3(.32, .42, .9), smoothstep(0., .45, t)) * pow(1. - t, 2.6) * .34;
  vec3 thruster = vec3(.75, .85, 1.) * pow(1. - t, 1.5) * .35;
  vec3 c = vInfo.z < .5 ? engine : thruster;
  outColor = vec4(encode(c * body * k * flicker * smoothstep(.6, 5., length(vRel))), 0.);
}`;
  G.source('plume', VS, FS);

  class Plume {
    constructor(gl) {
      this.gl = gl;
      this.program = G.program(gl, 'plume');
      const verts = [], index = [];
      for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEG; i++) verts.push(i / SEG, j / RINGS);
      for (let j = 0; j < RINGS; j++) {
        for (let i = 0; i < SEG; i++) {
          const a = j * (SEG + 1) + i, b = a + SEG + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      this.mesh = G.mesh(gl, {
        verts: Float32Array.from(verts),
        layout: [2],
        index: Uint16Array.from(index),
        instances: { layout: [4, 4, 4], max: MAX },
      });
      this.data = new Float32Array(MAX * 12);
    }

    /** scene.jets = [{ at, dir, power, radius, spread, length, kind: 0 motor | 1 jato }] em coordenadas do mundo */
    blend(scene) {
      const jets = (scene.jets || []).filter(j => j.power > 0.02).slice(0, MAX);
      if (!jets.length) return;
      const { gl, program: p } = this;
      jets.forEach((j, i) => this.data.set(
        [...V.sub(j.at, scene.camera.eye), j.power, ...j.dir, 0, j.radius, j.spread, j.length, j.kind],
        i * 12
      ));
      this.mesh.update(this.data, 0, jets.length * 12);
      p.use();
      gl.disable(gl.CULL_FACE);
      this.mesh.draw(jets.length);
      gl.enable(gl.CULL_FACE);
    }
  }

  LUA.Plume = Plume;
})();
