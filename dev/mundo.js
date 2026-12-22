// PROTOTYPE - NOT FOR PRODUCTION
// Vitrine do mundo: pedras, pegadas de verdade (o astronauta anda até aqui) e poeira.
//   ?model=world&t=segundos&run=1&blast=altura
'use strict';

LUA.showcase = LUA.showcase || {};
LUA.showcase.world = stage => {
  const { gl, renderer, terrain } = stage;
  const rocks = new LUA.Rocks({
    seed: CONFIG.seed,
    terrain,
    landforms: CONFIG.landforms,
    clear: [{ x: 0, z: 0, r: 45, max: 0.3 }],
  });
  const tracks = new LUA.Tracks(gl, renderer.ground, terrain.size);
  const dust = new LUA.Dust(gl, terrain);
  renderer.layers.unshift(tracks);
  renderer.add(new LUA.RockLayer(gl, rocks));
  renderer.add(dust);
  renderer.add(new LUA.Plume(gl));
  stage.rocks = rocks;
  const built = LUA.AstronautBody.build();
  const object = { mesh: LUA.gl.model(gl, built), rig: null, dust: 0.55, dustTop: 0.8, glow: 3 };
  const extra = {};
  return {
    objects: [object], extra,
    update(t, p) {
      const solids = (x, z, r) => rocks.solids(x, z, r);
      const walker = new LUA.Walker({ terrain, spec: LUA.astronautSpec(), solids }).place(p.x0 || 0, p.z0 || 0, 0);
      const body = new LUA.AstronautBody((x, z) => terrain.height(x, z));
      tracks.clear();
      dust.clear();
      if (p.blast) tracks.stamp('blast', walker.pos[0] + 5, walker.pos[2] - 6);
      for (let now = 0; now < t; now += 1 / 60) {
        dust.tick(now, walker.pos);
        const move = [Math.sin(now * 0.35) * 0.6, -0.8];
        walker.update(1 / 60, { move, run: !!p.run, jump: false }, LUA.tune.gravity);
        for (const s of body.update(1 / 60, { ...walker, yawRate: walker.yawRate })) {
          tracks.stamp('boot', s.pos[0], s.pos[2], s.yaw, 0.6 + 0.4 * s.strength);
          dust.step(s.pos, walker.vel, s.strength);
        }
        if (p.blast) dust.blast(1 / 60, [walker.pos[0] + 5, 0, walker.pos[2] - 6], p.blast, 0.7);
      }
      object.rig = body.rig;
      p.x = walker.pos[0];
      p.z = walker.pos[2];
      p.y = walker.pos[1] - terrain.height(p.x, p.z) + (p.up || 0.8);
      const nozzle = [p.x + 5, terrain.height(p.x, p.z) + p.blast, p.z - 6];
      const jet = { at: nozzle, dir: [0, -1, 0], power: 0.8, radius: 0.7, spread: 1.1, length: 7, kind: 0 };
      extra.jets = p.blast ? [jet] : [];
    },
  };
};
