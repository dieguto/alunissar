// PROTOTYPE - NOT FOR PRODUCTION
// Corpos animados: o que o olho desconfia e só a conta garante. Pé de apoio não escorrega, mão fica no
// mastro, nenhum osso dá tranco, nada vira NaN.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/actors/flag-designs.js', 'js/actors/walker.js', 'js/actors/foot.js',
  'js/actors/lander-model.js', 'js/actors/astronaut-model.js', 'js/actors/robot-model.js', 'js/actors/flag.js'
);
const V = LUA.v3;
const DT = 1 / 60;
const G = 1.62;
const terrain = load.terrain(LUA);
const ground = (x, z) => terrain.height(x, z);
const angle = (a, b) => {
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - 1) / 2;
  return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
};
const turn = (w0, w1) => {
  let trace = 0;
  for (let c = 0; c < 3; c++) {
    const l0 = Math.hypot(w0[c * 4], w0[c * 4 + 1], w0[c * 4 + 2]) || 1;
    const l1 = Math.hypot(w1[c * 4], w1[c * 4 + 1], w1[c * 4 + 2]) || 1;
    for (let r = 0; r < 3; r++) trace += w0[c * 4 + r] * w1[c * 4 + r] / (l0 * l1);
  }
  return Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI;
};

const report = r => {
  const cm = v => (v * 100).toFixed(1);
  console.log(`  escorrega ${cm(r.slide)} cm, afunda ${cm(r.sink)} cm, tranco ${r.jerk.toFixed(0)}° (${r.at}), ${r.steps} passos`);
};

/** Roda um corpo sobre um Walker e devolve o pior escorregão de apoio, o pior tranco e a pior afundada. */
function simulate(Body, spec, seconds, input, { soles, lift = 0, x = 0, z = 0, bones = null }) {
  const walker = new LUA.Walker({ terrain, spec }).place(x, z, 0);
  const body = new Body(ground);
  const out = { slide: 0, jerk: 0, sink: 0, steps: 0, walker, body };
  let before = null;
  const start = new Map();
  for (let t = 0; t < seconds; t += DT) {
    walker.update(DT, input(t, walker), G);
    out.steps += body.update(DT, { ...walker, yawRate: walker.yawRate }).length;
    for (const w of body.rig.world) assert.ok(w.every(Number.isFinite), 'NaN em t = ' + t.toFixed(2));
    if (before) {
      body.rig.world.forEach((w, i) => {
        const name = [...body.rig.names.keys()][i];
        if (bones && !bones(name)) return;
        const a = turn(before[i], w);
        if (a > out.jerk) {
          out.jerk = a;
          out.at = `${name} em t = ${t.toFixed(2)}`;
        }
      });
    }
    before = body.rig.world.map(w => w.slice());
    soles.forEach((sole, i) => {
      const f = body.feet[i], p = sole(body.rig);
      if (f.up || !walker.grounded || body.takeoff) {
        start.delete(i);
        return;
      }
      if (!start.has(i)) start.set(i, p);
      out.slide = Math.max(out.slide, Math.hypot(p[0] - start.get(i)[0], p[2] - start.get(i)[2]));
      out.sink = Math.max(out.sink, Math.abs(p[1] - lift - ground(p[0], p[2])));
    });
  }
  return out;
}

const human = { soles: ['L', 'R'].map((n, i) => rig => rig.point('foot' + n, [(i ? 1 : -1) * 0.118, 0.0, -0.2])) };
const dog = {
  lift: 0.034,
  soles: ['FL', 'FR', 'RL', 'RR'].map((n, i) => rig => rig.point('low' + n, [
    (i % 2 ? 1 : -1) * 0.205, 0.034, (i < 2 ? -1 : 1) * 0.3,
  ])),
};
const slalom = (t, w) => ({
  move: [Math.sin(t * 0.9) * 0.8, -1].map(v => v / Math.hypot(Math.sin(t * 0.9) * 0.8, 1)),
  run: false,
  jump: false,
});

test('astronauta: a ponta da bota de apoio não escorrega andando em curva', () => {
  const r = simulate(LUA.AstronautBody, LUA.astronautSpec(), 9, slalom, human);
  report(r);
  assert.ok(r.slide < 0.03);
  assert.ok(r.sink < 0.05);
  assert.ok(r.jerk < 45);
  assert.ok(r.steps > 12);
});
test('astronauta: correndo, pulando e parando não dá tranco', () => {
  const r = simulate(
    LUA.AstronautBody,
    LUA.astronautSpec(),
    12,
    t => ({
      move: t < 6 ? [0, -1] : t < 7 ? [1, 0] : [0, 0],
      run: t < 7,
      jump: (t > 3 && t < 3.4) || (t > 9 && t < 9.5),
    }),
    human
  );
  console.log(`  tranco ${r.jerk.toFixed(0)}° (${r.at}), ${r.steps} passos`);
  assert.ok(r.jerk < 60);
});
test('astronauta: sobe a encosta da cratera com as duas botas no chão', () => {
  const r = simulate(
    LUA.AstronautBody,
    LUA.astronautSpec(),
    8,
    () => ({ move: [-0.7, -0.7], run: false, jump: false }),
    { ...human, x: -190, z: -225 }
  );
  console.log(`  escorrega ${(r.slide * 100).toFixed(1)} cm, afunda ${(r.sink * 100).toFixed(1)} cm`);
  assert.ok(r.sink < 0.08);
});
test('astronauta: as mãos ficam no mastro durante os empurrões', () => {
  const walker = new LUA.Walker({ terrain, spec: LUA.astronautSpec() }).place(0, 0, 0.6);
  const body = new LUA.AstronautBody(ground);
  const ahead = LUA.quat.rotate(LUA.quat.y(0.6), [0, 0, -1]);
  const at = V.mad(walker.pos, ahead, 0.46);
  at[1] = ground(at[0], at[2]);
  for (let t = 0; t < 0.5; t += DT) {
    walker.update(DT, { move: [0, 0] }, G);
    body.update(DT, { ...walker });
  }
  const flag = new LUA.Flag({ pos: at, yaw: 0.6, seed: 3 });
  let worst = 0;
  while (!flag.done) {
    flag.update(DT, G);
    walker.update(DT, { move: [0, 0] }, G);
    body.update(DT, { ...walker, action: { type: 'plant', t: flag.progress, grips: flag.grips() } });
    if (flag.progress > 0.18 && flag.progress < 0.54) flag.grips().forEach((g, i) => {
      worst = Math.max(worst, V.dist(g, body.palm(i)));
    });
  }
  console.log(`  pior distância ${(worst * 100).toFixed(1)} cm`);
  assert.ok(worst < 0.04);
});
test('robô: pata de apoio parada no trote em curva e no passo lento', () => {
  const trot = simulate(LUA.RobotBody, LUA.robotSpec(), 9, slalom, {
    ...dog,
    bones: n => !/eyes|tail|tip|flag/.test(n),
  });
  const walk = simulate(
    LUA.RobotBody,
    LUA.robotSpec(),
    6,
    () => ({ move: [0, -0.4], run: false, jump: false }),
    { ...dog, bones: n => !/eyes|tail|tip|flag/.test(n) }
  );
  for (const r of [trot, walk]) {
    report(r);
    assert.ok(r.slide < 0.03);
    assert.ok(r.sink < 0.05);
    assert.ok(r.jerk < 60);
  }
});
test('robô: galope, pulo e ladeira da cratera escura', () => {
  const r = simulate(
    LUA.RobotBody,
    LUA.robotSpec(),
    10,
    t => ({ move: t < 7 ? [0.4, -0.9] : [0, 0], run: true, jump: t > 4 && t < 4.4 }),
    { ...dog, x: 300, z: -260, bones: n => !/eyes|tail|tip|flag/.test(n) }
  );
  console.log(`  tranco ${r.jerk.toFixed(0)}° (${r.at}), ${r.steps} toques`);
  assert.ok(r.jerk < 60);
  assert.ok(r.steps >= 16);
});
test('robô: a garra alcança o mastro', () => {
  const walker = new LUA.Walker({ terrain, spec: LUA.robotSpec() }).place(0, 0, 0);
  const body = new LUA.RobotBody(ground);
  const at = [0, 0, -0.92];
  at[1] = ground(0, -0.92);
  for (let t = 0; t < 0.4; t += DT) {
    walker.update(DT, { move: [0, 0] }, G);
    body.update(DT, { ...walker });
  }
  const flag = new LUA.Flag({ pos: at, yaw: 0, seed: 3 });
  let worst = 0;
  while (!flag.done) {
    flag.update(DT, G);
    body.update(DT, { ...walker, action: { type: 'plant', t: flag.progress, grips: flag.grips() } });
    if (flag.progress > 0.2 && flag.progress < 0.8) worst = Math.max(worst, V.dist(flag.grips()[0], body.claw()));
  }
  console.log(`  pior distância ${(worst * 100).toFixed(1)} cm`);
  assert.ok(worst < 0.09);
});
