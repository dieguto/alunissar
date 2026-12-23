// PROTOTYPE - NOT FOR PRODUCTION
// A missão no jogo de verdade, sem janela: o astronauta visita quatro locais a pé, o Caramelo entra no quinto.
import test, { after, before } from 'node:test';
import assert from 'node:assert';
import { openGame } from '../tools/player.mjs';

const WALK = ['curupira', 'iara', 'saci', 'sonda'];
const open = () => openGame({ width: 480, height: 270 });
const goTo = (page, id, near = 4) => page.eval(`{
  const s = game.mission.sites.find(s => s.id === '${id}');
  play.go(s.x, s.z, ${near}, 260);
}`);

test('a pé: quatro bandeiras em quatro locais', { concurrency: true }, async t => {
  const page = await open();
  t.after(() => page.close());
  await page.eval('game.begin({ landed: true }); play.step(1.5)');
  for (const [i, id] of WALK.entries()) {
    const time = await goTo(page, id);
    assert.ok(time > 0, `não chegou em ${id}`);
    assert.ok(await page.eval('play.plant()'), `não fincou em ${id}`);
    assert.strictEqual((await page.eval('play.state()')).done.length, i + 1, id);
  }
  assert.deepStrictEqual(page.errors, []);
});
test('no escuro de Boitatá o astronauta congela e é puxado; o Caramelo entra, finca e volta', { concurrency: true }, async t => {
  const page = await open();
  t.after(() => page.close());
  await page.eval(`game.begin({ landed: true }); play.step(1.5);
    for (const s of game.mission.sites) if (!s.robot) s.done = true;
    game.world.astronaut.place(290, -350, -1.5); play.step(5)`);
  const cold = await page.eval('play.state()');
  assert.ok(cold.cold > 0.2 && cold.cold < 0.4, `frio ${cold.cold}`);
  await page.eval('play.tap("KeyF"); play.step(3)');
  await page.eval('play.step(14)');
  const pulled = await page.eval('play.state()');
  assert.ok(Math.hypot(pulled.me[0] - 330, pulled.me[2] + 350) > 70, 'continua lá dentro');
  assert.ok(!pulled.done.includes('boitata'), 'a mão do astronauta não vale nesse local');

  await page.eval('game.world.astronaut.place(4, -8, 0); play.step(1); play.tap("KeyR")');
  assert.ok(await page.eval('play.step(15, [], g => g.world.robot.out)') > 0, 'não saiu do porão');
  assert.ok(await goTo(page, 'boitata', 8) > 0, 'não chegou');
  assert.ok(await page.eval('play.plant()'), 'não fincou');
  const end = await page.eval('play.state()');
  assert.strictEqual(end.done.length, 5);
  assert.match(end.card, /Missão cumprida/);
  assert.deepStrictEqual(page.errors, []);
});
test('no passeio sozinho X empurra o Caramelo: ele cai, se levanta e volta a seguir', { concurrency: true }, async t => {
  const page = await open();
  t.after(() => page.close());
  const r = await page.eval(`{
    game.begin({ landed: true }); play.step(1.5); play.tap('KeyR');
    play.step(15, [], g => g.world.robot.out); play.step(1); play.tap('KeyR'); play.step(1.5);
    const { robot, astronaut } = game.world, [x, , z] = robot.pos;
    astronaut.place(x, z + 1, 0); game.camera.yaw = 0; play.step(0.1); play.tap('KeyX');
    const down = play.step(1, [], () => robot.daze > 0), up = play.step(12, [], () => !robot.daze);
    play.go(x - 30, z, 2, 60); play.step(4);
    ({ down, up, who: game.mode.who, stands: !astronaut.fallen, gap: LUA.v3.dist(robot.pos, astronaut.pos) });
  }`);
  assert.ok(r.down >= 0 && r.down < 0.6, 'o empurrão não pegou nele');
  assert.ok(r.up > 1 && r.up < 8, `ficou ${r.up.toFixed(1)} s no chão`);
  assert.ok(r.who === 'astronaut' && r.stands, 'quem empurrou parado não cai');
  assert.ok(r.gap > 1 && r.gap < 9, `ficou a ${r.gap.toFixed(1)} m`);
  assert.deepStrictEqual(page.errors, []);
});
test('solto, o Caramelo segue o astronauta sem encostar nele', { concurrency: true }, async t => {
  const page = await open();
  t.after(() => page.close());
  await page.eval(`game.begin({ landed: true }); play.step(1.5); play.tap('KeyR');
    play.step(15, [], g => g.world.robot.out); play.step(1); play.tap('KeyR'); play.step(1.5)`);
  assert.strictEqual((await page.eval('play.state()')).who, 'astronaut');
  const gaps = await page.eval(`{
    const out = [];
    for (const [x, z] of [[-30, -30], [-70, -20], [-60, 30]]) {
      play.go(x, z, 2, 60);
      play.step(3);
      out.push(LUA.v3.dist(game.world.robot.pos, game.world.astronaut.pos));
    }
    out;
  }`);
  for (const g of gaps) assert.ok(g > 1 && g < 9, `ficou a ${g.toFixed(1)} m`);
  assert.deepStrictEqual(page.errors, []);
});
