// PROTOTYPE - NOT FOR PRODUCTION
// A viagem inteira da nave, no jogo de verdade e sem janela: descer, sair, voltar, decolar, cair e continuar.
import test, { after, before } from 'node:test';
import assert from 'node:assert';
import { openGame } from '../tools/player.mjs';

let page;
const state = () => page.eval('play.state()');
before(async () => {
  page = await openGame({ width: 480, height: 270 });
  await page.eval('game.menu.change("nations", 1)'); // sozinho: o passeio, que é o que se grava
});
after(() => page.close());

test('abre na tela de título, sem erro', async () => {
  await page.eval('play.step(1); game.draw()');
  assert.strictEqual((await state()).mode, 'title');
  assert.ok(await page.eval('game.menu.visible && game.menu.page === "title"'));
});
test('caindo antes do primeiro pouso dá para recomeçar do alto, com o piloto automático', async () => {
  await page.eval(`
    game.menu.change('assist', false);
    game.begin(); play.step(3, [], g => g.modeName === 'flight');
    play.step(60, [], g => g.modeName === 'wreck'); play.step(3)`);
  const s = await state();
  assert.strictEqual(s.mode, 'wreck');
  assert.match(s.card, /Tentar de novo[^]*piloto automático/);
  await page.eval('document.querySelectorAll("#card button")[1].click(); play.step(2)');
  const again = await state();
  assert.deepStrictEqual([again.mode, again.landed, await page.eval('game.mode.auto')], ['flight', false, true]);
  assert.ok(again.altitude > 40, `recomeçou a ${again.altitude} m`);
  await page.eval('game.menu.change("assist", true); game.home(); play.step(1)');
});
test('o piloto automático pousa na zona, macio, e grava a partida', async () => {
  const time = await page.eval(`
    game.begin({ auto: true });
    play.step(3, [], g => g.modeName === 'flight');
    play.step(90, [], g => g.world.ship.lander.landed)`);
  await page.eval('play.step(1.5)');
  const s = await state();
  assert.ok(time > 25 && time < 75, `levou ${time.toFixed(0)} s`);
  assert.ok(s.off < 4, `a ${s.off} m do alvo`);
  assert.match(s.card, /Pouso de manual/);
  assert.ok(await page.eval('LUA.store.read("mission", null).ship !== null'));
});
test('desce a escada e fica de pé ao lado da nave', async () => {
  const time = await page.eval('play.tap("KeyE"); play.step(20, [], g => g.modeName === "walk")');
  assert.ok(time > 3 && time < 16, `levou ${time.toFixed(0)} s`);
  await page.eval('play.step(1)');
  const s = await state();
  const ground = await page.eval(`game.world.terrain.height(${s.me[0]}, ${s.me[2]})`);
  assert.ok(Math.hypot(s.me[0], s.me[2]) < 8);
  assert.ok(Math.abs(s.me[1] - ground) < 0.03);
});
test('correndo, F para o corpo antes de fincar e o mastro fica na frente dele', async () => {
  await page.eval('play.go(-20, -24, 1.5, 30, true); play.plant()');
  const d = await page.eval(`{
    const a = game.world.astronaut, f = game.world.flags[0], to = LUA.v3.sub(f.pos, a.pos);
    ({ far: Math.hypot(to[0], to[2]), ahead: LUA.v3.dot(to, a.ahead) });
  }`);
  assert.ok(d.ahead > 0.3 && d.far < 0.6, JSON.stringify(d));
});
test('embarca, decola e pousa de novo', async () => {
  const back = await page.eval(`
    play.go(...[0, 2].map(i => game.world.ship.ladder().foot[i]), 1.2, 60);
    play.tap('KeyE');
    play.step(25, [], g => g.modeName === 'flight')`);
  assert.ok(back > 0, 'não embarcou');
  await page.eval('play.step(1); play.tap("Space"); play.step(7, ["Space"])');
  const up = await state();
  assert.ok(up.altitude > 12 && !up.landed, JSON.stringify(up));
  const time = await page.eval('play.tap("KeyT"); play.step(90, [], g => g.world.ship.lander.landed)');
  assert.ok(time > 0 && (await state()).off < 4);
});
test('caindo sem controle a nave quebra, e tentar de novo volta ao último pouso', async () => {
  await page.eval(`
    play.step(1); play.tap('Space'); play.step(9, ['Space']);
    game.menu.change('assist', false);
    play.step(40, [], g => g.modeName === 'wreck'); play.step(3)`);
  const s = await state();
  assert.strictEqual(s.mode, 'wreck');
  assert.match(s.card, /Tentar de novo/);
  assert.doesNotMatch(s.card, /piloto automático/, 'do chão não há descida para o piloto fazer');
  await page.eval('document.querySelector("#card button").click(); play.step(2)');
  const again = await state();
  assert.deepStrictEqual([again.mode, again.landed, again.crashed, again.flags], ['flight', true, null, 1]);
  await page.eval('game.menu.change("assist", true); 0');
});
test('voltar à tela inicial e continuar devolve bandeiras e nave', async () => {
  await page.eval('game.home(); play.step(1)');
  assert.match(await page.eval('document.getElementById("resume-save").textContent'), /Continuar com 0 de 5/);
  await page.eval('game.begin({ saved: true }); play.step(1.5)');
  const s = await state();
  assert.deepStrictEqual([s.mode, s.flags, s.landed], ['walk', 1, true]);
});
test('nada reclamou no console', () => assert.deepStrictEqual(page.errors, []));
