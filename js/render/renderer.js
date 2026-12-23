// PROTOTYPE - NOT FOR PRODUCTION
// Conduz o quadro: escreve o bloco de uniforms, desenha as sombras, a cena e o pós-processamento. Cada
// camada (chão, pedras, objetos, céu, poeira) é um objeto com os métodos que lhe interessam:
//   prepare(scene)  antes de tudo · shadow(scene, cascata) · opaque(scene) · sky(scene) · blend(scene)
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const G = LUA.gl, V = LUA.v3, M4 = LUA.mat4, { DEG } = LUA.math;
  const SHADOW_SIZE = 2048, SHADOW_DEPTH = 4000;
  // meias medidas de cada mapa de sombra, no plano de frente para o Sol: largura e altura em metros
  const CASCADES = [{ w: 12, h: 7 }, { w: 110, h: 26 }];

  const PLAIN_SUN = { color: [1, 1, 1], seen: 1 }; // sem eclipse

  /** Direções fixas do céu, a partir dos ajustes. */
  LUA.skyDirections = function (tune) {
    const e = tune.sun_elevation * DEG, el = tune.earth_elevation * DEG, az = tune.earth_azimuth * DEG;
    return {
      sun: [Math.cos(e), Math.sin(e), 0],
      earth: [-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)],
      earthRadius: tune.earth_radius * DEG,
    };
  };

  class Renderer {
    /** @param {HTMLCanvasElement} canvas @param {LUA.Terrain} terrain */
    constructor(canvas, terrain) {
      const gl = this.gl = G.context(canvas);
      if (!gl) throw new Error('WebGL2 indisponível');
      this.canvas = canvas;
      this.scale = 1;
      this.samples = 4;
      this.terrain = terrain;
      this.frame = G.block(gl, 116);
      this.sky = LUA.skyDirections(LUA.tune);
      this.maps = CASCADES.map(() => G.shadow(gl, SHADOW_SIZE));
      const s = this.sky.sun, x = V.norm(V.cross([0, 1, 0], s));
      this.sunBasis = [x, V.cross(s, x), s];
      this.ground = new LUA.Ground(gl, terrain);
      this.objects = new LUA.Objects(gl, terrain, this);
      this.post = new LUA.Post(gl);
      this.layers = [this.ground, this.objects, new LUA.Sky(gl, this)];
      gl.enable(gl.CULL_FACE);
    }

    /** Acrescenta uma camada, desenhada depois das que já existem. */
    add(layer) {
      this.layers.push(layer);
      return layer;
    }

    resize(width, height) {
      this.canvas.width = Math.max(2, Math.round(width));
      this.canvas.height = Math.max(2, Math.round(height));
      if (this.target) this.target.free();
      const w = Math.max(2, Math.round(width * this.scale));
      const h = Math.max(2, Math.round(height * this.scale));
      this.target = G.scene(this.gl, w, h, this.samples);
      this.post.resize(w, h);
    }

    /** Matriz relativa ao olho -> mapa de sombra, com o centro preso à grade de texels para a borda não tremer. */
    shadowMatrix(focus, eye, { w, h }) {
      const [X, Y, S] = this.sunBasis;
      const snap = (v, size) => Math.round(v / (2 * size / SHADOW_SIZE)) * (2 * size / SHADOW_SIZE);
      const row = (axis, k, center) => [axis[0] * k, axis[1] * k, axis[2] * k, (V.dot(eye, axis) - center) * k + 0.5];
      const a = row(X, 0.5 / w, snap(V.dot(focus, X), w));
      const b = row(Y, 0.5 / h, snap(V.dot(focus, Y), h));
      const c = row(S, -0.5 / SHADOW_DEPTH, V.dot(focus, S));
      return [a[0], b[0], c[0], 0, a[1], b[1], c[1], 0, a[2], b[2], c[2], 0, a[3], b[3], c[3], 1];
    }

    // ---- o que não precisa ser desenhado -------------------------------------------------------------------
    /** Uma esfera aparece na câmera? @param {number[]} p centro no mundo @param {number} r raio (m) */
    inView({ camera: c }, p, r) {
      const d = V.sub(p, c.eye), ty = Math.tan(c.fov / 2), tx = ty * this.canvas.width / this.canvas.height;
      d[1] -= (d[0] * d[0] + d[2] * d[2]) / (2 * LUA.tune.moon_radius); // a mesma curva de `bend`
      const z = V.dot(d, c.fwd);
      return z > -r
        && Math.abs(V.dot(d, c.right)) - z * tx < r * Math.hypot(1, tx)
        && Math.abs(V.dot(d, c.up)) - z * ty < r * Math.hypot(1, ty);
    }

    /** A sombra de uma esfera passa pelo mapa `cascade`? */
    inShadow({ focus }, cascade, p, r) {
      const { w, h } = CASCADES[cascade], [X, Y] = this.sunBasis, d = V.sub(p, focus);
      return Math.abs(V.dot(d, X)) < w + r && Math.abs(V.dot(d, Y)) < h + r;
    }

    writeFrame(scene) {
      const d = this.frame.data;
      const cam = scene.camera;
      const aspect = this.canvas.width / this.canvas.height;
      const tan = Math.tan(cam.fov / 2);
      const sky = this.sky;
      const put = (o, v, w) => {
        d.set(v, o);
        if (w !== undefined) d[o + 3] = w;
      };
      d.set(M4.mul(M4.perspective(cam.fov, aspect, cam.near), M4.viewRot(cam.right, cam.up, cam.fwd)), 0);
      CASCADES.forEach((c, i) => d.set(this.shadowMatrix(scene.focus, cam.eye, c), 16 + i * 16));
      put(48, cam.eye, scene.time);
      put(52, V.mul(cam.right, tan * aspect), 1 / (2 * LUA.tune.moon_radius));
      put(56, V.mul(cam.up, tan), 2 * tan / this.canvas.height);
      put(60, cam.fwd, 0);
      put(64, sky.sun, scene.sun.power);
      put(68, scene.earth || sky.earth, sky.earthRadius);
      put(72, scene.fill, this.terrain.sunSlope);
      for (let i = 0; i < 3; i++) {
        const l = scene.lamps && scene.lamps[i];
        put(76 + i * 4, l ? V.sub(l.pos, cam.eye) : [0, 0, 0], l ? l.reach : 0.01);
        put(88 + i * 4, l && l.dir ? l.dir : [0, -1, 0], l && l.dir ? l.cos : -2);
        put(100 + i * 4, l ? l.color : [0, 0, 0], l && l.soft || 0.25);
      }
      put(112, scene.sun.color, scene.sun.seen);
      this.frame.upload();
    }

    /**
     * Desenha um quadro.
     * @param {object} what time (s) · camera {eye, right, up, fwd, fov, near} · focus: centro das sombras e das
     *   pegadas · sun {power, color, seen: parte do disco que aparece} · earth: direção da Terra, se saiu do lugar ·
     *   stars: vezes o brilho das estrelas · fill: luz ambiente · objects, flags, jets, marks, flares: o que desenhar ·
     *   lamps: até três {pos, dir, cos, reach, soft, color} · look: ajustes de LUA.Post
     */
    draw(what) {
      const { gl, layers } = this, scene = { ...what, sun: { ...PLAIN_SUN, ...what.sun } };
      const each = (method, ...args) => {
        for (const l of layers) if (l[method]) l[method](scene, ...args);
      };
      this.writeFrame(scene);
      each('prepare');
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      this.maps.forEach((map, i) => {
        map.use();
        gl.clear(gl.DEPTH_BUFFER_BIT);
        each('shadow', i);
      });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      G.bind(gl, G.UNITS.uShadowNear, this.maps[0].tex);
      G.bind(gl, G.UNITS.uShadowFar, this.maps[1].tex);

      this.target.use();
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      each('opaque');
      gl.depthMask(false);
      each('sky');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      each('blend');
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      this.target.resolve();
      this.post.draw(
        this.target.out.tex,
        { exposure: 1, bloom: 0.05, grain: 0.02, fade: 1, frost: 0, cross: 0, time: scene.time, ...scene.look },
        this.canvas.width,
        this.canvas.height
      );
    }
  }

  LUA.Renderer = Renderer;
})();
