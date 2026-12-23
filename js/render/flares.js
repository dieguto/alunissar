// PROTOTYPE - NOT FOR PRODUCTION
// O clarão de cada farol aceso, visto de qualquer distância: um ponto que soma luz, maior e mais forte quando o farol está
// virado para a câmera. Só é o que se vê do farol; quem ilumina o chão são as três lanternas da cena.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, V = LUA.v3;
  const MAX = 16, FLOATS = 7;
  const LAMP = 78;                  // intensidade da lanterna que conta como brilho 1
  const GLOW = { side: 0.22, front: 1.9, narrow: 5 }; // brilho de lado e de frente, e o quanto o facho é estreito
  const SIZE = { near: 0.34, front: 0.5 };            // m de raio do clarão, e quanto cresce de frente
  const PULL = 0.4;                 // m para o lado de quem vê: o capacete não tapa a própria lâmpada
  const VS = `
#include <frame>
layout(location = 0) in float aOne;
layout(location = 1) in vec3 aAt; // relativo ao olho
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aSize; // m
out vec3 vColor;
void main() {
  gl_Position = uViewProj * vec4(bend(aAt * aOne), 1.);
  gl_PointSize = clamp(2. * aSize / (length(aAt) * uCamY.w), 9., 260.);
  vColor = aColor;
}`;
  const FS = `
#include <output>
in vec3 vColor;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  outColor = vec4(encode(vColor * (exp(-d * d * 42.) * 3. + exp(-d * 6.) * .32) * smoothstep(1., .55, d)), 0.);
}`;
  G.source('flare', VS, FS);

  class Flares {
    constructor(gl) {
      this.gl = gl;
      this.program = G.program(gl, 'flare');
      this.mesh = G.mesh(gl, {
        verts: new Float32Array([1]), layout: [1], mode: gl.POINTS, instances: { layout: [3, 3, 1], max: MAX },
      });
      this.data = new Float32Array(MAX * FLOATS);
    }

    /** scene.flares: lanternas como as de scene.lamps, quantas forem. */
    blend(scene) {
      const list = (scene.flares || []).slice(0, MAX);
      if (!list.length) return;
      list.forEach(({ pos, dir, color }, i) => {
        const way = V.sub(scene.camera.eye, pos), front = Math.max(0, V.dot(V.norm(way), dir)) ** GLOW.narrow;
        this.data.set([
          ...V.mad(V.mul(way, -1), V.norm(way), PULL),
          ...V.mul(color, (GLOW.side + GLOW.front * front) / LAMP),
          SIZE.near + SIZE.front * front,
        ], i * FLOATS);
      });
      this.mesh.update(this.data, 0, list.length * FLOATS);
      this.program.use();
      this.mesh.draw(list.length);
    }
  }

  LUA.Flares = Flares;
})();
