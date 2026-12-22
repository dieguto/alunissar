// PROTOTYPE - NOT FOR PRODUCTION
// Vitrine: carrega os scripts extras pedidos em ?src=, monta a cena e desenha o que o endereço pedir.
// Para trocar de ângulo sem recarregar: view({ yaw: 90, pitch: 5, t: 0.4 }).
'use strict';

(async function () {
  const query = Object.fromEntries(new URLSearchParams(location.search));
  const V = LUA.v3;
  const { DEG } = LUA.math;
  for (const src of (query.src || '').split(',').filter(Boolean)) {
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = '../' + src;
      s.onload = ok;
      s.onerror = () => fail(new Error('não achei ' + src));
      document.body.append(s);
    });
  }
  const terrain = new LUA.Terrain({ seed: CONFIG.seed, tune: LUA.tune, landforms: CONFIG.landforms });
  for (const step of terrain.build()) void step;
  const canvas = document.getElementById('view'), renderer = new LUA.Renderer(canvas, terrain);
  renderer.resize(innerWidth, innerHeight);
  const stage = { gl: renderer.gl, renderer, terrain, objects: [], update() { } };
  if (query.model) Object.assign(stage, LUA.showcase[query.model](stage, query));
  const params = { yaw: 30, pitch: 8, dist: 12, y: 1, x: 0, z: 0, fov: 40, t: 0, ...query };

  /** Desenha com os parâmetros novos. yaw e pitch em graus, em volta do ponto (x, chão + y, z). */
  window.view = function (change = {}) {
    Object.assign(params, change);
    const p = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Number.isNaN(+v) ? v : +v]));
    stage.update(p.t, p);
    const at = [p.x, terrain.height(p.x, p.z) + p.y, p.z];
    const yaw = p.yaw * DEG;
    const pitch = p.pitch * DEG;
    const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const eye = V.mad(at, back, p.dist);
    const fwd = V.mul(back, -1);
    const right = V.norm(V.cross(fwd, [0, 1, 0]));
    const up = V.cross(right, fwd);
    eye[1] = Math.max(eye[1], terrain.height(eye[0], eye[2]) + 0.15);
    renderer.draw({
      time: p.t,
      camera: { eye, right, up, fwd, fov: p.fov * DEG, near: 0.1 },
      focus: at,
      sun: { power: 13 },
      fill: [0.012, 0.015, 0.021],
      objects: stage.objects,
      lamps: stage.lamps,
      marks: stage.marks,
      look: {},
      ...stage.extra,
    });
    return null;
  };
  view();
  view();
  window.stage = stage;
  window.ready = true;
})().catch(err => { console.error(err); });
