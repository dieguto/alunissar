// PROTOTYPE - NOT FOR PRODUCTION
'use strict';
const test = require('node:test'), assert = require('node:assert');
const LUA = require('./load.js')('js/actors/flag-designs.js', 'js/actors/flag.js');
const V = LUA.v3;
const G = 1.62;
const run = (flag, seconds, each) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    flag.update(1 / 60, G);
    if (each) each(flag);
  }
  return flag;
};
const energy = f => {
  const c = f.cloth;
  let e = 0;
  for (let k = 0; k < c.n; k++) {
    const v2 = [0, 1, 2].reduce((s, a) => s + ((c.p[k * 3 + a] - c.q[k * 3 + a]) / LUA.Flag.STEP) ** 2, 0);
    e += v2 / 2 + G * c.p[k * 3 + 1];
  }
  return e / c.n;
};
/** O melhor de vários quadros: outro programa ocupando o processador não conta. */
const best = work => {
  let least = Infinity;
  for (let i = 0; i < 90; i++) {
    const t = performance.now();
    work();
    least = Math.min(least, performance.now() - t);
  }
  return least;
};

test('o pano não estica: até 10% dobrado e sacudido, até 4% aberto', () => {
  for (const design of [0, 4]) {
    run(new LUA.Flag({ pos: [0, 0, 0], yaw: 0.7, design, seed: 3 }), 6, f => {
      assert.ok(f.cloth.p.every(Number.isFinite));
      assert.ok(
        f.cloth.stretch < (f.age > LUA.Flag.PLANT_TIME + 0.4 ? 0.04 : 0.1),
        'esticão de ' + (f.cloth.stretch * 100).toFixed(1) + '%'
      );
    });
  }
});
test('sem ar ela balança por vários segundos, perde energia e depois dorme', () => {
  const f = run(new LUA.Flag({ pos: [0, 0, 0], yaw: 0, seed: 9 }), 3);
  assert.ok(f.cloth.speed > 0.02, 'parou cedo demais');
  const e0 = energy(f);
  run(f, 8);
  assert.ok(energy(f) < e0, 'ganhou energia');
  run(f, 45);
  assert.ok(f.asleep);
  const v = f.version;
  run(f, 1);
  assert.strictEqual(f.version, v, 'dormindo não deve recalcular');
});
test('o mastro desce 35 cm em três empurrões e as mãos ficam nele', () => {
  const f = new LUA.Flag({ pos: [10, 2, -4], yaw: 0, seed: 1 }), first = f.grips()[0][1];
  let last = f.rise, pushes = 0, moving = false;
  run(f, 1.3, () => {
    const now = last - f.rise > 1e-4;
    if (now && !moving) pushes++;
    moving = now;
    last = f.rise;
    const [l] = f.grips(), base = V.sub(l, f.pos), axis = V.norm(f.poleTop());
    assert.ok(V.len(V.reject(base, axis)) < 1e-6);
  });
  assert.strictEqual(pushes, 3);
  assert.ok(Math.abs(first - f.grips()[0][1] - 0.35) < 0.02);
  assert.ok(f.planted && !f.done);
  run(f, 1);
  assert.ok(f.done);
});
test('aberta, cobre quase toda a vareta e fica pendurada abaixo dela', () => {
  const f = run(new LUA.Flag({ pos: [0, 0, 0], yaw: 0, seed: 2 }), 20);
  const c = f.cloth;
  const corner = c.at(c.n - 1);
  const bottom = c.at(c.index(0, c.ny - 1));
  assert.ok(corner[0] > f.rod * 0.9 && corner[0] < f.rod * 1.1, 'canto em x = ' + corner[0]);
  assert.ok(corner[1] > 1.0 && corner[1] < 1.4, 'canto em y = ' + corner[1]);
  assert.ok(Math.abs(bottom[0]) < 0.06);
});
test('o jato derruba e o pano não atravessa o chão', () => {
  const f = run(new LUA.Flag({ pos: [0, 0, 0], yaw: 0, seed: 2 }), 4);
  assert.ok(f.knock([1, 0, 0]));
  run(f, 8, g => {
    for (let k = 0; k < g.cloth.n; k++) if (g.cloth.free[k]) assert.ok(g.cloth.p[k * 3 + 1] > 0.005);
  });
  assert.ok(f.poleTop()[1] < 0.35);
  assert.ok(f.poleTop()[0] > 1.9);
});
test('mesma semente, mesma bandeira', () => {
  const a = run(new LUA.Flag({ pos: [0, 0, 0], yaw: 1, seed: 7 }), 2);
  const b = run(new LUA.Flag({ pos: [0, 0, 0], yaw: 1, seed: 7 }), 2);
  assert.deepStrictEqual([...a.cloth.p], [...b.cloth.p]);
});
test('uma bandeira acordada cabe no quadro e quarenta dormindo não pesam', () => {
  const f = new LUA.Flag({ pos: [0, 0, 0], yaw: 0, seed: 4 }), awake = best(() => f.update(1 / 60, G));
  assert.ok(awake < 2.5, awake.toFixed(2) + ' ms por quadro');
  f.asleep = true;
  const asleep = best(() => { for (let i = 0; i < 40; i++) f.update(1 / 60, G); });
  assert.ok(asleep < 0.1, asleep.toFixed(2) + ' ms por quadro');
});
