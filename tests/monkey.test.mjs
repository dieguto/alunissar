// PROTOTYPE - NOT FOR PRODUCTION
// Um macaco no teclado: minutos de teclas sorteadas, com semente, no jogo de verdade. Não prova que o jogo é
// bom, prova que nenhuma sequência boba o trava, enterra alguém ou enche a tela de NaN.
import test from 'node:test';
import assert from 'node:assert';
import { openGame } from '../tools/player.mjs';

const MINUTES = 4;

/** Roda na página. Joga `minutes` ao acaso e devolve o que viu de errado. */
function monkey(seed, minutes) {
  const { game, LUA, play } = window, rng = new LUA.math.Rng(seed), wrong = new Set(), seen = {};
  const HOLD = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space', 'KeyQ', 'ArrowUp'];
  const TAP = ['KeyE', 'KeyE', 'KeyT', 'KeyG', 'KeyV', 'KeyL', 'KeyF', 'KeyF', 'KeyB', 'KeyR', 'KeyC', 'KeyP', 'KeyH'];
  const finite = (name, v) => { if (![].concat(v).every(Number.isFinite)) wrong.add(name + ' inválido: ' + v); };
  const check = () => {
    const { ship, astronaut, robot, terrain, flags, rivals } = game.world, p = game.camera.pose;
    finite('nave', ship.lander.pos);
    finite('astronauta', astronaut.pos);
    finite('robô', robot.pos);
    finite('câmera', [...p.eye, ...p.fwd]);
    for (const f of flags) finite('bandeira', f.pos);
    for (const r of rivals) finite(r.nation.id, [...r.astronaut.pos, ...r.ship.lander.pos]);
    if (game.modeName === 'walk') {
      for (const a of [astronaut, robot]) {
        if (a.pos[1] < terrain.height(a.pos[0], a.pos[2]) - 0.05) wrong.add(a.kind + ' embaixo do chão');
      }
    }
    if (p.eye[1] < terrain.height(p.eye[0], p.eye[2])) wrong.add('câmera embaixo do chão em ' + game.modeName);
    if (/NaN|undefined|null/.test(document.body.innerText)) wrong.add('texto quebrado: ' + document.body.innerText);
    seen[game.modeName] = (seen[game.modeName] || 0) + 1;
  };
  for (let t = 0; t < minutes * 60;) {
    const time = rng.range(0.1, 2.5);
    if (rng.next() < 0.6) play.tap(rng.pick(TAP));
    game.input.turn = [rng.range(-400, 400), rng.range(-200, 200)];
    play.step(time, HOLD.filter(() => rng.next() < 0.3));
    t += time;
    check();
    if (rng.next() < 0.1) game.draw();
    if (rng.next() < 0.04) {
      game.pause(true);
      play.step(0.2);
      document.getElementById('resume').click();
    }
    const button = document.querySelector('#card:not([hidden]) button');
    if (button && rng.next() < 0.3) button.click();
  }
  const gl = game.world.renderer.gl;
  game.draw();
  const error = gl.getError();
  if (error) wrong.add('erro do WebGL ' + error);
  return { wrong: [...wrong], seen, stats: game.mission.stats };
}

for (const [seed, start] of [[11, '{}'], [29, '{ landed: true }'], [47, '{ landed: true, nations: 3 }'], [83, '{ nations: 6 }']]) {
  test(`semente ${seed}: ${MINUTES} minutos ao acaso`, { concurrency: true }, async t => {
    const page = await openGame({ width: 480, height: 270 });
    t.after(() => page.close());
    await page.eval(`game.begin(${start}); play.step(1.5); 0`);
    const r = await page.eval(`(${monkey})(${seed}, ${MINUTES})`);
    console.log('  ' + JSON.stringify(r.seen) + ' ' + JSON.stringify(r.stats));
    assert.deepStrictEqual(r.wrong, []);
    assert.deepStrictEqual(page.errors, []);
  });
}
