// PROTOTYPE - NOT FOR PRODUCTION
// Desenha as pedras por instância, perto com mais faces e longe com menos. A lista de cada tamanho só é
// refeita quando a câmera anda uma fração do alcance dela.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, V = LUA.v3, MAX = 1800;
  // passo: quanto a câmera anda até refazer · near: até onde vale a malha detalhada
  const LODS = [
    { step: 30, near: 90, fine: 3, coarse: 1, cascades: [0, 1] },
    { step: 10, near: 14, fine: 2, coarse: 0, cascades: [0, 1] },
    { step: 2.5, near: 0, fine: 0, coarse: 0, cascades: [0] },
  ];

  const VERT = `
#include <frame>
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aAt;
layout(location = 3) in vec4 aTurn;
layout(location = 4) in vec4 aLook;
uniform vec3 uAnchor;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 place() { return uAnchor + aAt.xyz + turn(aTurn, aPos * aLook.xyz * aAt.w); }`;
  const VS = VERT + `
out vec3 vRel, vNormal, vLocal;
out float vTint;
void main() {
  vRel = place();
  vNormal = turn(aTurn, aNormal / aLook.xyz);
  vLocal = aPos * aAt.w + aLook.w * 31.;
  vTint = aLook.w;
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
}`;
  const FS = `
#include <frame>
#include <noise>
#include <ground>
#include <shadow>
#include <light>
#include <output>
in vec3 vRel, vNormal, vLocal;
in float vTint;
void main() {
  vec3 n = normalize(vNormal), v = normalize(-vRel), q = vLocal * 5.;
  vec2 xz = vRel.xz + uEye.xz;
  float dist = length(vRel), fine = smoothstep(60., 8., dist);
  float a = valueNoise(q), b = valueNoise(vLocal * 23.), e = .3;
  vec3 slope = a - vec3(valueNoise(q + vec3(e, 0, 0)), valueNoise(q + vec3(0, e, 0)), valueNoise(q + vec3(0, 0, e)));
  n = normalize(n + (.5 / e * slope + (b - .5) * .35) * fine * .8);
  // a pedra é mais clara que o chão, e o pó que assentou em cima dela tem a cor dele
  vec3 stone = mix(vec3(.12, .117, .112), vec3(.24, .232, .22), vTint) * (.75 + .5 * a);
  vec3 albedo = mix(stone, vec3(.14, .136, .129), smoothstep(.55, .85, n.y + (a - .5) * .35));
  float mu0 = max(dot(n, uSun.xyz), 0.), lit = 0.;
  if (mu0 > 0.) {
    lit = reliefLight(xz, .05, texture(uMacroG, macroUv(xz)), .03 + dist * uCamY.w) * objectShadow(vRel + n * .03);
  }
  vec3 light = sunlight() * (.62 * lit * regolith(mu0, max(dot(n, v), 0.), dot(uSun.xyz, v)));
  light += vec3(.021, .0205, .0195) * sunlight() * (.5 - .4 * n.y); // o que o chão em volta devolve
  light += uFill.rgb * 1.5 + lamps(vRel, n, v, 1.);
  outColor = vec4(encode(albedo * light), 1.);
}`;
  const DEPTH = VERT + `
uniform int uCascade;
void main() {
  gl_Position = vec4((uShadowMat[uCascade] * vec4(place(), 1.)).xyz * 2. - 1., 1.);
}`;

  G.source('rock', VS, FS);
  G.source('rockDepth', DEPTH, 'void main() {}');

  class RockLayer {
    /** @param {WebGL2RenderingContext} gl @param {LUA.Rocks} rocks */
    constructor(gl, rocks) {
      this.gl = gl;
      this.rocks = rocks;
      this.program = G.program(gl, 'rock');
      this.depth = G.program(gl, 'rockDepth');
      this.buffer = new Float32Array(MAX * 12);
      const mesh = (shape, detail) => {
        const m = LUA.rockMesh(rocks.seed + 40 + shape, detail);
        return G.mesh(gl, { ...m, layout: [3, 3], instances: { layout: [4, 4, 4], max: MAX } });
      };
      this.groups = LODS.map((lod, k) => ({
        ...lod,
        k,
        at: null,
        anchor: [0, 0, 0],
        batches: Array.from({ length: LUA.Rocks.SHAPES * 2 }, (_, i) => ({
          mesh: mesh(i >> 1, i & 1 ? lod.coarse : lod.fine),
          n: 0,
        })),
      }));
    }

    rebuild(g, eye) {
      const r = LUA.Rocks.CLASSES[g.k].view, list = this.rocks.near(g.k, eye[0], eye[2], r);
      if (g.k === 0) for (const p of this.rocks.placed) this.rocks.push(p, eye[0], eye[2], r, list);
      g.at = [eye[0], eye[2]];
      g.anchor = [Math.round(eye[0]), Math.round(eye[1]), Math.round(eye[2])];
      g.batches.forEach((batch, i) => {
        const fine = !(i & 1);
        let n = 0;
        for (const s of list) {
          if (s.shape !== i >> 1
            || n >= MAX
            || (Math.hypot(s.x - eye[0], s.z - eye[2]) < g.near + s.r * 8) !== fine) {
            continue;
          }
          this.buffer.set(
            [s.x - g.anchor[0], s.y - g.anchor[1], s.z - g.anchor[2], s.r, ...s.q, ...s.squash, s.tint],
            n++ * 12
          );
        }
        batch.n = n;
        if (n) batch.mesh.update(this.buffer, 0, n * 12);
      });
    }

    prepare(scene) {
      const eye = scene.camera.eye;
      for (const g of this.groups) {
        if (!g.at || Math.hypot(eye[0] - g.at[0], eye[2] - g.at[1]) > g.step) this.rebuild(g, eye);
      }
    }

    draw(p, scene, groups) {
      const { gl } = this;
      p.use();
      for (const g of groups) {
        gl.uniform3fv(p.u.uAnchor, V.sub(g.anchor, scene.camera.eye));
        for (const b of g.batches) if (b.n) b.mesh.draw(b.n);
      }
    }

    shadow(scene, cascade) {
      this.depth.use();
      this.gl.uniform1i(this.depth.u.uCascade, cascade);
      this.draw(this.depth, scene, this.groups.filter(g => g.cascades.includes(cascade)));
    }

    opaque(scene) { this.draw(this.program, scene, this.groups); }
  }

  LUA.RockLayer = RockLayer;
})();
