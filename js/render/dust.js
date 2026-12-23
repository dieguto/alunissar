// PROTOTYPE - NOT FOR PRODUCTION
// Poeira no vácuo. Não existe nuvem: sem ar, cada grão segue a sua parábola e cai, todos ao mesmo tempo. A
// trajetória é fechada, p = p0 + v t - g t² / 2, então a placa calcula tudo e o processador só manda o
// lançamento. O jato do motor sai rente ao chão, em lençol radial, como nos filmes da Apollo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl;
  const M = LUA.math;
  const V = LUA.v3;
  const { TAU, clamp, sat, lerp, Rng } = M;
  const MAX = 9000, FLOATS = 12;
  const KIND = { grain: 0, streak: 1, gas: 2 };

  const VS = `
#include <frame>
#include <ground>
#include <shadow>
// origem, nascimento · velocidade, duração · tamanho, opacidade, tipo, sorteio
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aFrom;
layout(location = 2) in vec4 aVel;
layout(location = 3) in vec4 aLook;
uniform vec3 uAnchor;
uniform float uGravity;
out vec2 vUv;
out float vAlpha;
flat out vec2 vKind;
out float vLight;
void main() {
  float t = uEye.w - aFrom.w, life = aVel.w;
  vUv = aCorner;
  vKind = aLook.zw;
  vAlpha = 0.;
  vLight = 0.;
  gl_Position = vec4(0, 0, 2, 1);
  if (t < 0. || t > life) return;
  float k = t / life, fall = aLook.z > .5 ? 0. : uGravity;
  vec3 at = uAnchor + aFrom.xyz + aVel.xyz * t - vec3(0, .5 * fall * t * t, 0);
  vec3 speed = aVel.xyz - vec3(0, fall * t, 0), view = normalize(at), side, up;
  float size = aLook.x;
  if (aLook.z < .5) {
    side = normalize(cross(view, vec3(0, 1, 0)));
    up = cross(side, view);
    size *= .6 + .9 * k;
    vAlpha = aLook.y * smoothstep(0., .06, k) * (1. - k * k);
    side *= size;
    up *= size;
  } else if (aLook.z < 1.5) {
    vec3 dir = normalize(speed);
    side = normalize(cross(dir, view) + 1e-5) * size * (1. + 2. * k);
    up = dir * length(speed) * .06;
    vAlpha = aLook.y * smoothstep(0., .12, k) * pow(1. - k, 1.5);
  } else {
    side = normalize(cross(view, vec3(0, 1, 0)));
    up = cross(side, view);
    size *= 1. + 5. * k;
    vAlpha = aLook.y * (1. - k) * (1. - k);
    side *= size;
    up *= size;
  }
  vec2 xz = at.xz + uEye.xz;
  vLight = aLook.z > 1.5 ? 1. : objectShadow(at) * reliefLight(xz, .15, texture(uMacroG, macroUv(xz)), .05);
  gl_Position = uViewProj * vec4(bend(at + side * aCorner.x + up * aCorner.y), 1.);
}`;
  const FS = `
#include <frame>
#include <output>
in vec2 vUv;
in float vAlpha, vLight;
flat in vec2 vKind;
uniform sampler2D uNoise;
void main() {
  float r = length(vUv), a = vAlpha * smoothstep(1., .15, r);
  if (a < .002) discard;
  if (vKind.x < .5) {
    float g = texture(uNoise, vUv * .11 + vKind.y).b;
    a *= smoothstep(.32, .75, g + (1. - r) * .35);
  }
  // contra o Sol a poeira acende
  vec3 view = normalize(uCamZ.xyz);
  float toward = max(dot(view, uSun.xyz), 0.);
  vec3 lit = vKind.x > 1.5 ? vec3(.8, .88, 1.) * 1.6
      : vec3(.172, .167, .158) * (sunlight() * (vLight * (.42 + .9 * pow(toward, 6.))) + uFill.rgb * 2. + .02);
  outColor = vec4(encode(lit) * a, vKind.x > 1.5 ? 0. : a);
}`;

  G.source('dust', VS, FS);

  class Dust {
    /** @param {WebGL2RenderingContext|null} gl nulo nos testes: só a física @param {LUA.Terrain} terrain */
    constructor(gl, terrain, seed = 5) {
      Object.assign(this, {
        gl,
        terrain,
        rng: new Rng(seed),
        data: new Float32Array(MAX * FLOATS),
        head: 0,
        used: 0,
        dirty: [],
        time: 0,
        anchor: [0, 0, 0],
        owed: 0,
      });
      if (gl) {
        this.program = G.program(gl, 'dust');
        this.mesh = G.mesh(gl, {
          verts: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          layout: [2],
          mode: gl.TRIANGLE_STRIP,
          instances: { layout: [4, 4, 4], max: MAX },
        });
      }
    }

    /** Marca o instante atual e a origem dos números enviados à placa; mudar de origem apaga o que está no ar. */
    tick(time, near) {
      this.time = time;
      if (Math.hypot(near[0] - this.anchor[0], near[2] - this.anchor[2]) > 1500) {
        this.anchor = near.map(Math.round);
        this.clear();
      }
    }

    /** Tira do ar tudo o que ainda não caiu. */
    clear() {
      this.data.fill(0);
      this.head = this.used = 0;
      this.dirty = [[0, MAX]];
    }

    /** Lança um grão. A duração do voo sai da altura do chão onde ele vai cair. */
    launch(p, v, size, alpha, kind = KIND.grain, life = 0) {
      if (!life) {
        const g = LUA.tune.gravity;
        let drop = 0;
        for (let i = 0; i < 2; i++) {
          life = (v[1] + Math.sqrt(Math.max(0, v[1] * v[1] + 2 * g * drop))) / g;
          drop = Math.max(0, p[1] - this.terrain.height(p[0] + v[0] * life, p[2] + v[2] * life));
        }
        life = clamp(life, 0.1, 14);
      }
      const o = this.head * FLOATS;
      this.data.set(
        [
          p[0] - this.anchor[0], p[1] - this.anchor[1], p[2] - this.anchor[2], this.time, v[0], v[1], v[2], life,
          size, alpha, kind, this.rng.next(),
        ],
        o
      );
      const last = this.dirty[this.dirty.length - 1];
      if (last && last[1] === this.head) {
        last[1]++;
      } else {
        this.dirty.push([this.head, this.head + 1]);
      }
      this.head = (this.head + 1) % MAX;
      this.used = Math.min(MAX, Math.max(this.used, this.head || MAX));
    }

    /** Leque de grãos: `lean` empurra na direção [x, z]; `up` e `out` são velocidades (m/s). */
    spray(p, { count, up, out, lean = [0, 0], size = 0.05, alpha = 0.5, radius = 0.06 }) {
      const r = this.rng;
      for (let i = 0; i < count; i++) {
        const a = r.next() * TAU;
        const s = out * Math.sqrt(r.next());
        const h = up * (0.25 + 0.75 * r.next() ** 1.5);
        const c = Math.cos(a);
        const n = Math.sin(a);
        this.launch(
          [p[0] + c * radius * r.next(), p[1] + 0.02, p[2] + n * radius * r.next()],
          [c * s + lean[0] * r.range(0.4, 1.1), h, n * s + lean[1] * r.range(0.4, 1.1)],
          size * r.range(0.5, 1.4),
          alpha * r.range(0.5, 1)
        );
      }
    }

    /** Passo: a bota chuta um pouco de pó para a frente. */
    step(p, vel, strength) {
      this.spray(p, {
        count: Math.round(5 + 26 * strength),
        up: 0.35 + 1.1 * strength,
        out: 0.25 + 0.7 * strength,
        lean: [vel[0] * 0.35, vel[2] * 0.35],
        size: 0.035 + 0.035 * strength,
        alpha: 0.3 + 0.35 * strength,
        radius: 0.13,
      });
    }

    /**
     * Jato do motor batendo no chão.
     * @param {number} dt
     * @param {number[]} at ponto do chão
     * @param {number} height distância do bocal ao chão
     * @param {number} thrust potência de 0 a 1
     * @param {number} [detail] de longe bastam menos grãos, cada um maior: fração dos de perto
     */
    blast(dt, at, height, thrust, detail = 1) {
      const reach = sat(0.35 + thrust) * sat(1.12 - height / 36) ** 1.4;
      if (reach <= 0.01) return;
      this.owed += reach * 2600 * detail * dt;
      const r = this.rng, ring = 0.8 + height * 0.22, big = 1 / Math.sqrt(detail);
      for (; this.owed >= 1; this.owed--) {
        const a = r.next() * TAU;
        const c = Math.cos(a);
        const n = Math.sin(a);
        const d = ring * r.range(0.5, 1.5);
        const speed = lerp(14, 46, r.next()) * (0.45 + 0.55 * reach);
        const climb = r.range(0.004, 0.075);
        const x = at[0] + c * d, z = at[2] + n * d;
        this.launch(
          [x, this.terrain.height(x, z) + 0.05, z],
          [c * speed, speed * climb, n * speed],
          r.range(0.14, 0.6) * big,
          0.5 * (0.3 + 0.7 * reach) * r.range(0.4, 1),
          KIND.streak,
          r.range(0.35, 1)
        );
      }
    }

    /** Nuvem do impacto de uma queda. */
    crash(p) {
      this.spray(p, { count: 3200, up: 10, out: 14, size: 0.13, alpha: 0.5, radius: 1.6 });
      this.spray(p, { count: 1600, up: 3, out: 24, size: 0.3, alpha: 0.45, radius: 2.4 });
    }

    /** Sopro curto de um jato de atitude. */
    puff(p, dir) {
      const r = this.rng;
      for (let i = 0; i < 2; i++) {
        this.launch(
          p, V.add(V.mul(dir, r.range(4, 9)), [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)]), 0.07, 0.1, KIND.gas,
          r.range(0.08, 0.2)
        );
      }
    }

    prepare() {
      for (const [a, b] of this.dirty) this.mesh.update(this.data.subarray(a * FLOATS, b * FLOATS), a);
      this.dirty = [];
    }

    blend(scene) {
      if (!this.used) return;
      const { gl, program: p } = this;
      p.use();
      gl.disable(gl.CULL_FACE);
      gl.uniform3fv(p.u.uAnchor, V.sub(this.anchor, scene.camera.eye));
      gl.uniform1f(p.u.uGravity, LUA.tune.gravity);
      this.mesh.draw(this.used);
      gl.enable(gl.CULL_FACE);
    }
  }

  LUA.Dust = Dust;
})();
