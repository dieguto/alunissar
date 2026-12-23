// PROTOTYPE - NOT FOR PRODUCTION
'use strict';
const test = require('node:test'), assert = require('node:assert'), load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/world/rocks.js', 'js/world/surface.js', 'js/game/strings.js', 'js/game/mission.js'
);
const terrain = load.terrain(LUA);
const sites = CONFIG.sites;
const make = () => new LUA.Mission(sites);
const at = id => sites.find(s => s.id === id);
const flag = (id, by = 'astronaut', off = 0) => ({ x: at(id).x + off, z: at(id).z, by });

test('uma bandeira dentro do raio cumpre o local, uma só vez', () => {
  const m = make(), a = m.plant(flag('iara', 'astronaut', 19)), b = m.plant(flag('iara'));
  assert.strictEqual(a.site.id, 'iara');
  assert.ok(a.first);
  assert.strictEqual(b.site, null);
  assert.strictEqual(m.doneCount, 1);
  assert.strictEqual(m.stats.flags, 2);
  assert.strictEqual(m.plant(flag('saci', 'astronaut', 23)).site, null);
});
test('Boitatá só vale com o robô', () => {
  const m = make();
  assert.strictEqual(m.plant(flag('boitata')).site, null);
  assert.strictEqual(m.plant(flag('boitata', 'robot')).site.id, 'boitata');
});
test('a missão termina na quinta e só avisa uma vez', () => {
  const m = make(), ends = sites.map(s => m.plant(flag(s.id, 'robot')).finished);
  assert.deepStrictEqual(ends, [false, false, false, false, true]);
  assert.strictEqual(m.plant({ x: 0, z: 0, by: 'robot' }).finished, false);
});
test('a nota do pouso segue velocidade, deslize e distância', () => {
  const m = make(), rate = (down, slide, off) => m.rate({ down, slide, tilt: 0 }, off, 1.6);
  assert.strictEqual(rate(1, 0.1, 5), 'perfect');
  assert.strictEqual(rate(1, 0.1, 40), 'good');
  assert.strictEqual(rate(2.4, 0.1, 5), 'rough');
  assert.strictEqual(rate(1, 1.5, 5), 'rough');
  assert.strictEqual(m.stats.softest, 1);
  assert.strictEqual(m.stats.landings, 4);
});
test('salvar e carregar devolve o mesmo estado', () => {
  const m = make();
  m.plant(flag('sonda'));
  m.stats.walked = 321;
  const n = make().load(JSON.parse(JSON.stringify(m.save())));
  assert.deepStrictEqual(n.save(), m.save());
  assert.ok(n.sites.find(s => s.id === 'sonda').done);
});
test('todo local tem texto, chão bom para bandeira e o nome certo de escuridão', () => {
  for (const s of sites) {
    const t = LUA.text.sites[s.id];
    assert.ok(t && t.name && t.near.text && t.done.text, s.id);
    let good = 0, total = 0, lit = 0;
    for (let a = 0; a < 40; a++) {
      const r = s.r * Math.sqrt((a + 0.5) / 40);
      const x = s.x + r * Math.cos(a * 2.4);
      const z = s.z + r * Math.sin(a * 2.4);
      const n = terrain.normal(x, z, 0.5);
      total++;
      if (n[1] > 0.85) good++;
      if (terrain.sunlight(x, terrain.height(x, z) + 1.5, z) > 0.5) lit++;
    }
    const height = terrain.height(s.x, s.z).toFixed(1);
    console.log(`  ${s.id}: ${good}/${total} pontos planos o bastante, ${lit}/${total} no sol, altura ${height} m`);
    assert.ok(good / total > 0.6, s.id);
    if (s.robot) {
      assert.ok(lit < total * 0.1, 'Boitatá devia ser escuro');
    } else {
      assert.ok(lit > total * 0.5, s.id + ' está na sombra');
    }
  }
});
test('a rampa liga o porão ao chão sem degrau', () => {
  const s = new LUA.Surface({ height: () => 0, normal: () => [0, 1, 0] });
  s.openRamp([0, 1.2, 0], [0, 0, -2], 0.5, 1.5);
  assert.strictEqual(s.height(0, 1), 1.2);
  assert.ok(Math.abs(s.height(0.3, -1) - 0.6) < 1e-9);
  assert.strictEqual(s.height(0.6, -1), 0);
  assert.strictEqual(s.height(0, -2.1), 0);
  assert.ok(s.normal(0, -1)[2] < -0.4);
  s.closeRamp();
  assert.strictEqual(s.height(0, 1), 0);
});
test('as pedras barram quem anda e deixam livre a zona de pouso', () => {
  const rocks = new LUA.Rocks({
    seed: CONFIG.seed,
    terrain,
    landforms: CONFIG.landforms,
    clear: [{ x: 0, z: 0, r: 45, max: 0.24 }],
    placed: CONFIG.boulders,
  });
  assert.strictEqual(rocks.solids(0, 0, 40).length, 0);
  assert.ok(rocks.solids(93, -158, 1).length >= 1);
  const a = rocks.near(0, 500, 500, 200).length, b = rocks.near(0, 500, 500, 200).length;
  assert.strictEqual(a, b);
  assert.ok(a > 3, 'poucas pedras grandes: ' + a);
});
test('número em português sai do formatador feito na carga: criar um durante o jogo custa quadros', t => {
  const { NumberFormat } = Intl, { toLocaleString } = Number.prototype;
  let made = 0;
  t.after(() => {
    Intl.NumberFormat = NumberFormat;
    Number.prototype.toLocaleString = toLocaleString;
  });
  Intl.NumberFormat = function (...a) {
    made++;
    return new NumberFormat(...a);
  };
  Number.prototype.toLocaleString = function (...a) {
    made++;
    return toLocaleString.apply(this, a);
  };
  assert.deepStrictEqual([LUA.number(1234.56, 1), LUA.number(87.4), LUA.number(-0.25, 1)], ['1.234,6', '87', '-0,3']);
  assert.strictEqual(made, 0);
});
