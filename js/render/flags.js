// PROTOTYPE - NOT FOR PRODUCTION
// Desenha as bandeiras. Cada uma tem o seu buffer, reenviado só enquanto o pano se mexe. O náilon é fino:
// contra o Sol ele acende por dentro, e guarda os vincos de quem viajou dobrado em uma caixa.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, V = LUA.v3, FAR = 900;
  const SIZE = 2.8;  // m em volta do pé: cabe a bandeira em qualquer posição
  const STALE = 1.5; // m que ela anda até a luz do chão em volta ser medida de novo

  const VS = `
#include <frame>
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aUvMat;
uniform vec3 uAt;
out vec3 vRel, vNormal, vUvMat, vLocal;
void main() {
  vRel = uAt + aPos;
  vLocal = aPos;
  vNormal = aNormal;
  vUvMat = aUvMat;
  gl_Position = uViewProj * vec4(bend(vRel), 1.);
}`;
  const FS = `
#include <frame>
#include <noise>
#include <ground>
#include <shadow>
#include <light>
#include <output>
in vec3 vRel, vNormal, vUvMat, vLocal;
uniform sampler2D uFlag;
uniform vec4 uBase; // luz do chão, altura do pé, parte dos pontos que não aparece, semente dos amassados
/** Altura dos vincos da embalagem: quatro dobras de pé, duas deitadas, e amassado miúdo. */
float creases(vec2 uv) {
  vec2 f = abs(fract(uv * vec2(4., 3.) + .5) - .5) / vec2(4., 3.);
  float s = sin(floor(uv.x * 4. + .5) * 2.4 + uBase.w) * smoothstep(.012, 0., f.x)
      + cos(floor(uv.y * 3. + .5) * 3.1 + uBase.w) * smoothstep(.012, 0., f.y);
  return s * .004 + valueNoise(vec3(uv * vec2(26., 18.), uBase.w)) * .006
      + valueNoise(vec3(uv * vec2(70., 48.), uBase.w + 9.)) * .0018;
}
void main() {
  if (dither() < uBase.z) discard;
  vec3 v = normalize(-vRel), n = normalize(vNormal), l = uSun.xyz;
  vec2 xz = vRel.xz + uEye.xz;
  float up = max(vRel.y + uEye.y - uBase.y, 0.);
  bool cloth = vUvMat.z < .5;
  if (cloth && dot(n, v) < 0.) n = -n;
  vec3 sun = sunlight()
      * (.25 * objectShadow(vRel + n * .02) * reliefLight(xz, up, texture(uMacroG, macroUv(xz)), .03));
  vec3 ground = uBase.x * uSunColor.rgb * vec3(1., .975, .93), color;
  if (cloth) {
    vec2 uv = vUvMat.xy, e = vec2(.004, 0);
    vec3 tx = normalize(dFdx(vLocal) + 1e-6), tangent = normalize(cross(vec3(0, 1, 0), n) + 1e-5),
        side = cross(n, tangent);
    float h = creases(uv);
    n = normalize(n - tangent * (creases(uv + e.xy) - h) / e.x * .55 - side * (creases(uv + e.yx) - h) / e.x * .4);
    vec3 c = pow(texture(uFlag, uv).rgb, vec3(2.2)) * .72;
    float nl = dot(n, l);
    if (min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)) < .008) c *= .82; // bainha
    // a luz que atravessa vem do outro lado do pano: a sombra dele mesmo não conta
    vec3 back = sunlight() * (.25 * reliefLight(xz, up, texture(uMacroG, macroUv(xz)), .03));
    color = c * (sun * max(nl, 0.) + ground * (.6 - .4 * n.y) + uFill.rgb * 2. + lamps(vRel, n, v, 0.) * .25)
        + c * c * back * max(-nl, 0.) * .85;
  } else {
    vec3 c = vec3(.78, .77, .74);
    float nl = max(dot(n, l), 0.);
    color = c * sun * (min(ggx(n, v, l, .34), 16.) + nl * .12) + c * environment(reflect(-v, n), .34, ground)
        + c * (ground * .25 + lamps(vRel, n, v, 0.) * .08);
  }
  outColor = vec4(encode(color), 1.);
}`;
  const DEPTH = `
#include <frame>
layout(location = 0) in vec3 aPos;
uniform vec3 uAt;
uniform int uCascade;
void main() { gl_Position = vec4((uShadowMat[uCascade] * vec4(uAt + aPos, 1.)).xyz * 2. - 1., 1.); }`;

  G.source('flag', VS, FS);
  G.source('flagDepth', DEPTH, 'void main() {}');

  class Flags {
    constructor(gl, renderer) {
      this.gl = gl;
      this.renderer = renderer;
      this.program = G.program(gl, 'flag');
      this.depth = G.program(gl, 'flagDepth');
      const { index, floats } = LUA.flagIndex();
      this.count = index.length;
      this.data = new Float32Array(floats);
      this.textures = new Map();
      this.items = new Map();
      this.ibo = gl.createBuffer();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }

    /** Textura do desenho, pintada na primeira vez em que aparece. */
    texture(design) {
      const d = LUA.flagDesigns[design], key = d.id + (d.version || '');
      if (this.textures.has(key)) return this.textures.get(key);
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = Math.round(640 / d.ratio);
      d.draw(canvas.getContext('2d'), canvas.width, canvas.height);
      const tex = G.texture(this.gl, { format: 'RGBA8', source: canvas, mips: true, aniso: true });
      this.textures.set(key, tex);
      return tex;
    }

    /** Buffer da bandeira, criado quando ela surge e reenviado quando o pano muda. */
    item(flag, power) {
      const gl = this.gl;
      let it = this.items.get(flag);
      if (!it) {
        it = {
          vao: gl.createVertexArray(),
          vbo: gl.createBuffer(),
          version: -1,
          at: null,
        };
        gl.bindVertexArray(it.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, it.vbo);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        [0, 12, 24].forEach((off, loc) => {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 36, off);
        });
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
        gl.bindVertexArray(null);
        this.items.set(flag, it);
      }
      if (!it.at || V.dist(it.at, flag.pos) > STALE) {
        it.at = flag.pos.slice();
        it.light = this.renderer.objects.groundLight(flag.pos[0], flag.pos[2], power);
      }
      if (it.version !== flag.version) {
        it.version = flag.version;
        gl.bindBuffer(gl.ARRAY_BUFFER, it.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, LUA.flagGeometry(flag, this.data));
      }
      return it;
    }

    prepare(scene) {
      const flags = scene.flags || [], eye = scene.camera.eye;
      this.visible = flags.filter(f => V.dist(f.pos, eye) < FAR).map(flag => ({
        flag,
        it: this.item(flag, scene.sun.power),
        at: V.sub(flag.pos, eye),
      }));
      if (this.items.size > flags.length) {
        for (const [flag, it] of this.items) if (!flags.includes(flag)) {
          this.gl.deleteBuffer(it.vbo);
          this.gl.deleteVertexArray(it.vao);
          this.items.delete(flag);
        }
      }
    }

    /** @param {object} p programa @param {(v: object) => boolean} shows quais entram @param {Function} [draw] */
    each(p, shows, draw) {
      const gl = this.gl;
      gl.disable(gl.CULL_FACE);
      p.use();
      for (const v of this.visible) {
        if (!shows(v)) continue;
        gl.uniform3fv(p.u.uAt, v.at);
        if (draw) draw(v);
        gl.bindVertexArray(v.it.vao);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.enable(gl.CULL_FACE);
    }

    shadow(scene, cascade) {
      if (!this.visible.length) return;
      this.depth.use();
      this.gl.uniform1i(this.depth.u.uCascade, cascade);
      this.each(this.depth, v => this.renderer.inShadow(scene, cascade, v.flag.pos, SIZE));
    }

    opaque(scene) {
      if (!this.visible.length) return;
      const { gl, program: p } = this;
      this.each(p, v => this.renderer.inView(scene, v.flag.pos, SIZE), ({ flag, it }) => {
        G.bind(gl, p.unit.uFlag, this.texture(flag.design));
        gl.uniform4f(p.u.uBase, it.light, flag.ground, flag.veil || 0, flag.seed % 64);
      });
    }
  }

  LUA.Flags = Flags;

  // ---- vitrine: ?model=flag&design=0&t=segundos ------------------------------------------------------------------
  LUA.showcase = LUA.showcase || {};
  LUA.showcase.flag = stage => {
    stage.renderer.add(new Flags(stage.gl, stage.renderer));
    const extra = { flags: [] };
    return {
      objects: [], extra,
      update(t, p) {
        extra.flags = [];
        const many = p.many || 1;
        for (let i = 0; i < many; i++) {
          const x = (i - (many - 1) / 2) * 2.6;
          const flag = new LUA.Flag({
            pos: [x, stage.terrain.height(x, 0), 0],
            yaw: (p.face || 0) * LUA.math.DEG,
            design: many > 1 ? i % LUA.flagDesigns.length : p.design || 0,
            seed: 5 + i,
          });
          for (let now = 0; now < t; now += 1 / 60) {
            if (p.knock && now > p.knock) flag.knock([0.4, 0, -1]);
            flag.update(1 / 60, LUA.tune.gravity);
          }
          extra.flags.push(flag);
        }
      },
    };
  };
})();
