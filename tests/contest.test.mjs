// PROTOTYPE - NOT FOR PRODUCTION
// O pique-bandeira no jogo de verdade, sem janela e pelo teclado: escolher quantas nações, fincar a base, roubar,
// levar para casa, ser pego, levantar, tomar de volta e ganhar. Os adversários ficam parados onde o teste os põe.
import test, { after, before } from 'node:test';
import assert from 'node:assert';
import { openGame } from '../tools/player.mjs';
import { callReferee } from '../tools/referee.mjs';

let page;
/** Corpo de função que roda na página, com `ref`, `play` e `game` à mão. */
const run = code => page.eval(`(() => { ${code}\n })()`);
before(async () => {
  page = await openGame({ width: 480, height: 270 });
  await callReferee(page);
});
after(() => page.close());

test('menu: cada bandeira da fileira escolhe quantas jogam, e uma só é o passeio de antes', async () => {
  const seen = await run(`return [1, 2, 3, 4, 5, 6].map(n => {
    const buttons = [...document.querySelectorAll('#nations button')];
    buttons[n - 1].click();
    return [document.getElementById('count').textContent, buttons.filter(b => b.classList.contains('on')).length,
      buttons.findIndex(b => b.getAttribute('aria-checked') === 'true') + 1, LUA.store.read('settings').nations];
  })`);
  assert.deepStrictEqual(seen, [1, 2, 3, 4, 5, 6].map(n => [n === 1 ? 'Sozinho' : `${n} nações`, n, n, n]));
  for (const n of [1, 6]) {
    const got = await run(`game.home(); game.menu.change('nations', ${n}); document.getElementById('start-landed').click();
      play.step(1.5); return [game.modeName, game.rules instanceof LUA.Contest ? ref.match.teams.map(t => t.nation.id) : 'solo']`);
    assert.deepStrictEqual(got, ['walk', n === 1 ? 'solo' : ['brasil', 'eua', 'china', 'russia', 'india', 'japao']]);
  }
});
test('B só oferece desenhos que nenhum adversário usa, e só até a base existir', async () => {
  const r = await run(`game.begin({ nations: 6, landed: true }); play.step(1.5);
    const taken = ref.sides.slice(1).map(s => s.design), seen = [];
    for (let i = 0; i < LUA.flagDesigns.length + 2; i++) { play.tap('KeyB'); seen.push(game.design); }
    return { clash: seen.filter(d => taken.includes(d)), kinds: new Set(seen).size }`);
  assert.deepStrictEqual(r.clash, []);
  assert.ok(r.kinds >= 2);
});
test('cair fincando a primeira não custa a bandeira: levanta e finca outra', async () => {
  const r = await run(`game.begin({ nations: 2, landed: true }); play.step(1.5); play.go(0, -18, 1, 30); play.step(1);
    const me = game.world.astronaut, mine = () => game.world.flags.filter(f => !f.piece).length;
    play.tap('KeyF'); play.step(6, [], () => me.planting); play.step(0.6);
    me.fall({ vel: [1.5, 0.4, 0], spin: [0, 0, -2], why: 'trip' }); play.step(4, [], () => me.lying);
    const left = [mine(), !!ref.me.team.base];
    play.step(6, ['KeyW'], () => !me.fallen); play.step(0.5);
    play.tap('KeyF'); play.step(9, [], () => ref.me.team.base);
    return { left, base: !!ref.me.team.base, score: ref.match.score(ref.me.team), chosen: (play.tap('KeyB'), ref.toast()) }`);
  assert.deepStrictEqual(r.left, [0, false]);
  assert.deepStrictEqual([r.base, r.score], [true, 1]);
  assert.match(r.chosen, /já está de pé/);
});
test('roubo pelo teclado: arranca, corre até em casa, finca, e vale um ponto', async () => {
  const r = await run(`ref.start(4); const { me, sides: [, a] } = ref;
    ref.away(a, 25); ref.put(me, a, 0.1, 2.1); play.step(0.3);
    play.tap('KeyF');
    const pull = play.step(6, [], () => me.team.load), took = ref.toast();
    const far = ref.flat(me.body.pos, [me.team.base[0], 0, me.team.base[1]]);
    const outside = (play.step(0.8), play.tap('KeyF'), ref.toast());
    const time = play.go(me.team.base[0] + 2, me.team.base[1] + 1.5, 1, 90); play.step(0.8);
    play.tap('KeyF'); play.step(8, [], () => !me.team.load && !me.body.busy);
    return { pull, took, outside, far, time, score: ref.match.score(me.team), theirs: ref.match.score(a.team), said: ref.toast(), over: !!ref.match.winner }`);
  console.log(`  arrancou em ${r.pull.toFixed(1)} s, correu ${r.far.toFixed(0)} m em ${r.time} s`);
  assert.ok(r.pull > 0 && r.time > 0);
  assert.match(r.took, /nas suas costas/);
  assert.match(r.outside, /até o seu círculo/);
  assert.deepStrictEqual([r.score, r.theirs, r.said, r.over], [2, 0, '2 de 3 na sua base', false]);
});
test('pego fora do círculo: cai, perde a bandeira, levanta com um toque de Espaço e toma de volta', async () => {
  const r = await run(`ref.start(4); const { me, sides: [, a, b] } = ref;
    ref.put(me, me, 14, 0, 1.57); ref.give(me, b); ref.put(a, me, 20, 0); a.prey = me;
    const hit = play.step(8, [], () => me.body.fallen), said = ref.toast();
    a.prey = null;
    const out = { hit, said, mine: !!me.team.load, his: !!a.team.load };
    play.step(8, [], () => me.body.lying); play.step(0.3);
    out.lying = me.body.fallen; play.tap('Space');
    out.up = play.step(4, [], () => !me.body.fallen);
    play.step(LUA.tune.shield_time + 0.2);
    ref.put(a, me, 24, 0); a.body.walker.vel = [0, 0, 0]; ref.put(me, me, 19, 0.3, -1.57); game.camera.yaw = -1.57;
    out.back = play.step(6, ['KeyW', 'ShiftLeft'], () => me.team.load); out.fell = a.body.fallen; out.text = ref.toast();
    return out`);
  console.log(`  pego em ${r.hit.toFixed(1)} s, de pé ${r.up.toFixed(1)} s depois do toque, tomou de volta em ${r.back.toFixed(1)} s`);
  assert.ok(r.hit > 0);
  assert.match(r.said, /derrubaram você e ficaram com a bandeira/);
  assert.deepStrictEqual([r.mine, r.his, r.lying], [false, true, true]);
  assert.ok(r.up > 0 && r.back > 0 && r.fell);
  assert.match(r.text, /Você tomou a bandeira/);
});
test('dentro do próprio círculo ninguém derruba, nem quem leva bandeira', async () => {
  const r = await run(`ref.start(3); const { me, sides: [, a, b] } = ref;
    ref.put(me, me, 4, 0); ref.give(me, b); ref.put(a, me, 5.5, 0); a.prey = me;
    const safe = play.step(3, [], () => me.body.fallen);
    return { safe, floored: a.body.fallen, load: !!me.team.load }`);
  assert.strictEqual(r.safe, -1);
  assert.deepStrictEqual([r.floored, r.load], [true, true], 'quem entrou é que cai');
});
test('a meta encerra a partida: bandeiras à vista ao lado do cartão, e jogar de novo com as mesmas nações', async () => {
  const r = await run(`ref.start(3); const { me, sides: [, a] } = ref;
    ref.put(me, me, 5, 1.5); ref.give(me, a); play.step(0.4);
    play.tap('KeyF'); play.step(8, [], () => ref.match.winner);
    const won = ref.match.winner === me.team;
    play.step(8, [], g => g.modeName === 'finale'); play.step(4);
    const card = document.getElementById('card'), text = card.innerText, edge = card.getBoundingClientRect().left / innerWidth;
    const tops = () => ref.match.held(me.team).map(({ flag: { pos: [x, y, z] } }) => game.camera.project([x, y + 2, z], innerWidth / innerHeight)[0]);
    const seen = [...tops(), ...(play.step(15), tops())];
    card.querySelector('button').click(); play.step(1.5);
    return { won, text, seen, edge, mode: game.modeName, n: ref.match.teams.length, fresh: !ref.match.winner && !ref.me.team.base }`);
  assert.ok(r.won);
  assert.ok(r.seen.length === 4 && r.seen.every(x => x > 0.02 && x < r.edge), `mastros em ${r.seen.map(x => x.toFixed(2))} da largura, cartão desde ${r.edge.toFixed(2)}`);
  assert.match(r.text, /O Brasil venceu/);
  assert.match(r.text, /2 bandeiras de pé/);
  assert.deepStrictEqual([r.mode, r.n, r.fresh], ['walk', 3, true]);
});
test('quem perde também vê o final', async () => {
  const text = await run(`ref.start(3); const { me, sides: [, a] } = ref;
    ref.give(a, me); ref.put(a, a, 2, 1.5); a.body.replant(game.world.renderer.sky.sun);
    a.brain.update = (dt, g) => a.body.update(dt, LUA.still, g);
    play.step(8, [], () => ref.match.winner); play.step(8, [], g => g.modeName === 'finale'); play.step(4);
    return document.getElementById('card').innerText`);
  assert.match(text, /Os EUA venceram/);
});
test('nave perdida: a reserva desce, e os outros não esperam', async () => {
  const r = await run(`game.begin({ nations: 3 }); play.step(3, [], g => g.modeName === 'flight'); play.step(20);
    const l = game.world.ship.lander, [x, , z] = l.pos;
    l.place({ pos: [x, game.world.terrain.height(x, z) + 8, z], vel: [0, -14, 0], yaw: 0 });
    play.step(4, [], g => g.modeName === 'wreck'); play.step(3);
    const card = document.getElementById('card'), text = card.innerText, clock = ref.match.clock;
    card.querySelector('button').click(); play.step(2);
    const back = { mode: game.modeName, crashed: game.world.ship.lander.crashed, high: game.world.ship.lander.altitude };
    play.step(60, [], () => ref.sides.slice(1).every(s => s.team.base));
    return { text, back, ran: ref.match.clock > clock, bases: ref.sides.slice(1).every(s => s.team.base) }`);
  assert.match(r.text, /reserva/);
  assert.deepStrictEqual([r.back.mode, r.back.crashed], ['flight', null]);
  assert.ok(r.back.high > 100 && r.ran && r.bases);
});
test('parado, Espaço de novo no ar vira um mortal para trás; no chão, querer andar levanta', async () => {
  const r = await run(`game.begin({ landed: true }); play.step(1.5); const me = game.world.astronaut; me.place(-14, -14, 0); play.step(0.5);
    const seen = []; me.events.push = function (...e) { seen.push(...e); return Array.prototype.push.apply(this, e); };
    play.step(0.35, ['Space']); play.step(0.25); play.tap('Space');
    play.step(6, [], () => seen.some(e => e.type === 'landed')); play.step(1);
    const flip = seen.find(e => e.type === 'landed'), said = ref.toast();
    me.fall({ vel: [0, 0, 1], spin: [1, 0, 0], why: 'trip' }); play.step(6, [], () => me.lying);
    const up = play.step(5, ['KeyW'], () => !me.fallen);
    return { flip, said, up, at: me.pos }`);
  assert.deepStrictEqual([r.flip.back, r.flip.turns, r.flip.how], [true, 1, 'clean']);
  assert.strictEqual(r.said, 'Mortal para trás');
  assert.ok(r.up > 0 && r.at.every(Number.isFinite));
});
test('nada reclamou no console', () => assert.deepStrictEqual(page.errors, []));
