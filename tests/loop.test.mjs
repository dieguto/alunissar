// PROTOTYPE - NOT FOR PRODUCTION
// O laço de quadros de verdade, com o relógio do navegador e teclas que passam pelos eventos da página. Pega
// o que o jogo de relógio parado não vê: tecla que não chega, quadro que não desenha, pausa que não segura.
import test, { after, before } from 'node:test';
import assert from 'node:assert';
import { openPage } from '../tools/browser.mjs';

let page;
const where = () => page.eval('game.mode.focus().slice()');
const hold = async (code, ms) => {
  await page.key(code, true);
  await page.sleep(ms);
  await page.key(code, false);
};
before(async () => {
  page = await openPage({ page: 'index.html', width: 640, height: 360 });
  await page.until('window.game', 60000);
});
after(() => page.close());

test('o botão começa a partida, e W anda', async () => {
  await page.eval('document.getElementById("start-landed").click()');
  await page.until('game.modeName === "walk" && !game.fading', 8000);
  const from = await where();
  await hold('KeyW', 1800);
  const to = await where();
  assert.ok(Math.hypot(to[0] - from[0], to[2] - from[2]) > 0.8, `${from} -> ${to}`);
});
test('F uma vez finca uma bandeira só', async () => {
  await page.eval('game.world.astronaut.place(-14, -14, 0); 0');
  await page.sleep(300);
  await hold('KeyF', 80);
  await page.until('game.mission.stats.flags === 1', 9000);
  await page.sleep(500);
  assert.strictEqual(await page.eval('game.world.flags.length'), 1);
});
test('Esc para o mundo e volta', async () => {
  await hold('Escape', 40);
  await page.until('game.paused && game.menu.visible', 3000);
  const t = await page.eval('game.time');
  await page.sleep(400);
  assert.strictEqual(await page.eval('game.time'), t);
  await page.eval('document.getElementById("resume").click()');
  await page.sleep(400);
  assert.ok(await page.eval('game.time') > t);
});
test('o desenho não fica preto', async () => {
  const light = await page.eval(`new Promise(done => requestAnimationFrame(() => {
    game.draw();
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 32; c.height = 18;
    g.drawImage(document.getElementById('view'), 0, 0, 32, 18);
    const d = g.getImageData(0, 0, 32, 18).data;
    done(d.reduce((s, v, i) => i % 4 === 3 ? s : s + v, 0) / (32 * 18 * 3));
  }))`);
  assert.ok(light > 12, `brilho médio ${light.toFixed(1)}`);
});
test('nada reclamou no console', () => assert.deepStrictEqual(page.errors, []));
