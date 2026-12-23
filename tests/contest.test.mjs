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
test('arremesso: a marca aparece no chão, pausar desiste sem jogar, e o mouse joga tão bem quanto o teclado', async () => {
  const r = await run(`ref.start(3); const { me, sides: [, a] } = ref, { world } = game;
    ref.put(me, me, 20, 0); ref.give(me, a); play.step(0.6); game.camera.yaw = 0;
    const { flag } = me.team.load, spots = () => world.marks.filter(m => m.r < 4), hold = (key, s) => { game.input.fresh.add(key); play.step(s, [key]); };
    const keys = () => document.getElementById('prompts').innerText, before = keys();
    hold('KeyZ', 1); game.report();
    const [mark] = spots(), out = { before, aiming: me.body.aiming, shown: spots().length, label: document.getElementById('markers').innerText };
    out.far = Math.hypot(mark.x - me.body.pos[0], mark.z - me.body.pos[2]);
    game.pause(true); out.paused = [me.body.aiming, !!me.team.load]; game.pause(false); play.step(1.2);
    out.kept = [!!me.team.load, !!flag.flight, spots().length];
    hold('Mouse2', 1); play.step(0.6);
    out.flying = [!!flag.flight, !!me.team.load, spots().length, ref.match.score(me.team)];
    const { to } = flag.flight; out.off = Math.hypot(to[0] - mark.x, to[2] - mark.z);
    out.land = play.step(12, [], () => flag.standing); out.where = Math.hypot(flag.foot[0] - to[0], flag.foot[2] - to[2]);
    play.step(0.1); out.gone = spots().length;
    return out`);
  console.log(`  a marca a ${r.far.toFixed(1)} m; caiu a ${r.off.toFixed(2)} m dela, ${r.land.toFixed(1)} s depois`);
  assert.match(r.before, /Arremessar/);
  assert.deepStrictEqual([r.aiming, r.shown, r.paused, r.kept], [true, 1, [false, true], [true, false, 0]]);
  assert.match(r.label, /Cai aqui/);
  assert.ok(r.far > 35 && r.far < 48);
  assert.deepStrictEqual(r.flying, [true, false, 1, 1]);
  assert.ok(r.off < 0.3 && r.land > 5 && r.where < 0.01 && r.gone === 0);
});
test('empurrão pelo teclado e pelo mouse: derruba quem está de costas, e diz quem caiu', async () => {
  for (const key of ['KeyX', 'Mouse0']) {
    const r = await run(`ref.start(3); const { me, sides: [, a] } = ref;
      ref.put(me, me, 20, 0, 0); ref.put(a, me, 20, -1.1, 0); game.camera.yaw = 0; play.step(0.3); play.tap('${key}');
      const time = play.step(1, [], () => a.body.fallen);
      return { time, said: ref.toast(), back: me.body.fallen }`);
    assert.ok(r.time > 0 && r.time < 0.5 && !r.back, key);
    assert.match(r.said, /Você derrubou os EUA/);
  }
});
test('G: o Caramelo sai da nave, senta na base, avisa do intruso, derruba o ladrão, e G de novo traz ele de volta', async () => {
  const r = await run(`ref.start(3); const { me, sides: [, a] } = ref, { robot } = game.world, { guard } = ref.rules;
    const at = () => Math.hypot(robot.pos[0] - me.team.base[0], robot.pos[2] - me.team.base[1]);
    ref.put(me, me, 40, 0); play.step(0.3); play.tap('KeyG'); const said = ref.toast();
    const time = play.step(60, [], () => at() < 4 && robot.walker.speed < 0.1), label = ref.rules.baseSign(me.team).name;
    ref.put(a, me, 0.5, 0.6); play.step(1);
    const alert = ref.rules.baseSign(me.team).name, happy = robot.happy > 0;
    const piece = ref.match.pieces.find(p => p.owner === me.team); ref.give(a, me);
    a.brain.update = (dt, g) => a.body.update(dt, a.body.fallen ? LUA.still : { move: [1, 0], run: true, jump: false }, g);
    const bite = play.step(12, [], () => a.body.fallen), told = ref.toast(), tired = ref.rules.baseSign(me.team).name;
    play.step(3); const down = [!!piece.carrier, !!piece.home];
    play.tap('KeyR'); play.step(1.2); const lead = game.mode.who; play.tap('KeyG'); play.step(0.2);
    return { said, time, label, alert, happy, bite, told, tired, down, lead, after: [game.mode.who, guard.on], heel: ref.toast() }`);
  console.log(`  chegou em ${r.time.toFixed(0)} s, derrubou ${r.bite.toFixed(1)} s depois do roubo`);
  assert.match(r.said, /Caramelo de guarda/);
  assert.ok(r.time > 0 && r.bite > 0 && r.happy);
  assert.match(r.label, /Caramelo de guarda/);
  assert.match(r.alert, /na sua base/);
  assert.match(r.told, /O Caramelo derrubou os EUA/);
  assert.match(r.tired, /recarrega em \d+ s/);
  assert.deepStrictEqual([r.down, r.lead, r.after], [[false, false], 'robot', ['astronaut', false]]);
  assert.match(r.heel, /volta para junto/);
});
test('jipe pelo teclado: E sobe, W A S D dirigem, do banco não se mexe em bandeira, e E desce', async () => {
  const r = await run(`ref.start(3); const { me } = ref, { garage } = ref.rules.arena, { jeep } = garage, { camera } = game;
    const keys = () => document.getElementById('prompts').innerText, beside = () => { const [x, , z] = jeep.door(-1); me.body.place(x - 1, z, 0); play.step(0.4); };
    beside(); const out = { before: keys(), rows: document.querySelectorAll('#hints li').length };
    play.tap('KeyE'); out.board = play.step(6, [], () => me.body.ride && me.body.ride.seated); play.step(0.3);
    out.seated = [keys(), game.audio.loops ? 1 : 0, document.getElementById('hints').innerText];
    const from = [...jeep.pos], yaw = jeep.rover.yaw; play.step(3, ['KeyW']);
    out.fast = jeep.speed; out.gone = ref.flat(from, jeep.pos); out.back = camera.pose.eye[1] - jeep.pos[1];
    play.step(1.5, ['KeyW', 'KeyA']); out.turned = LUA.math.angle(yaw, jeep.rover.yaw);
    out.behind = Math.abs(LUA.math.angle(camera.yaw, jeep.rover.yaw));
    play.tap('KeyF'); out.hands = ref.toast();
    play.tap('KeyV'); play.step(0.8, ['KeyW']); out.visor = [game.mode.first, V3.dist(camera.pose.eye, me.body.body.head().pos)]; play.tap('KeyV');
    play.tap('KeyR'); play.step(0.2); out.dog = game.mode.who; out.parked = play.step(9, [], () => jeep.speed < 0.05); play.tap('KeyR'); play.step(0.2);
    play.tap('KeyE'); out.off = play.step(4, [], () => !me.body.ride); play.step(0.3);
    out.foot = ref.flat(me.body.pos, jeep.door(garage.nearest(me.body))); out.walked = game.mission.stats.walked;
    return out`.replace(/V3/g, 'LUA.v3'));
  console.log(`  subiu em ${r.board.toFixed(1)} s, ${r.gone.toFixed(0)} m em 3 s, chegou a ${r.fast.toFixed(1)} m/s, virou ${(r.turned * 57.3).toFixed(0)}° e desceu em ${r.off.toFixed(1)} s`);
  assert.match(r.before, /Subir no jipe/);
  assert.ok(r.board > 0 && r.board < 4);
  assert.match(r.seated[0], /Descer do jipe/);
  assert.match(r.seated[2], /freio de mão/);
  assert.ok(r.fast > 4.5 && r.gone > 6, 'não acelerou');
  assert.ok(r.turned > 0.3, 'A não vira à esquerda');
  assert.ok(r.behind < 0.9, 'a câmera ficou para trás na curva');
  assert.match(r.hands, /Desça do jipe/);
  assert.ok(r.visor[0] && r.visor[1] < 0.2, 'o visor não está na cabeça');
  assert.deepStrictEqual([r.dog, r.parked > 0], ['robot', true], 'sem ninguém nos pedais ele tem de parar');
  assert.ok(r.off > 0 && r.foot < 0.8 && r.walked < 25, 'desceu longe da porta, ou contou a viagem como caminhada');
});
test('jipe: atropelar derruba e diz quem, ser empurrado tira do banco, e a partida pode acabar ao volante', async () => {
  const r = await run(`ref.start(3); const { me, sides: [, a, b] } = ref, { arena } = ref.rules, { garage } = arena, { jeep } = garage, out = {};
    const ride = () => { jeep.park(...arena.center, 0); const [x, , z] = jeep.door(-1); me.body.place(x - 0.6, z, 0); play.step(0.3); play.tap('KeyE'); play.step(5, [], () => me.body.ride && me.body.ride.seated); };
    ref.away(b, 40); ride();
    a.body.place(jeep.pos[0], jeep.pos[2] - 14, Math.PI); a.prey = null;
    out.hit = play.step(6, ['KeyW'], () => a.body.fallen); out.said = ref.toast(); out.aboard = !!me.body.ride;
    play.step(6, ['KeyS'], () => jeep.speed < 0.6); play.step(5, [], () => jeep.speed < 0.1);
    const [dx, , dz] = jeep.door(me.body.ride.side); b.body.place(dx + (dx - jeep.pos[0]) * 0.1, dz, 0);
    b.body.push(me.body); out.pushed = play.step(3, [], () => me.body.fallen); out.free = !me.body.ride && !jeep.driver;
    play.step(9, ['KeyW'], () => !me.body.fallen); ride(); out.again = !!me.body.ride;
    const { goal } = ref.match; for (const s of [a, b]) if (ref.match.score(me.team) < goal) { const p = ref.match.pieces.find(q => q.owner === s.team); ref.match.take(me.team, p); ref.match.deliver(me.team); }
    play.step(0.5, ['KeyW']); out.won = !!ref.match.winner;
    out.finale = play.step(12, [], () => game.modeName === 'finale'); play.step(4);
    out.end = [!!me.body.ride, !!jeep.driver, document.getElementById('card').hidden];
    return out`);
  assert.ok(r.hit > 0, 'passou sem derrubar');
  assert.match(r.said, /atropelou/);
  assert.deepStrictEqual([r.aboard, r.pushed > 0, r.free, r.again, r.won], [true, true, true, true, true]);
  assert.ok(r.finale > 0);
  assert.deepStrictEqual(r.end, [false, false, false], 'ficou sentado na festa');
});
test('jipe: um esbarrão que não derruba ninguém não aparece como atropelamento', async () => {
  const said = await run(`ref.start(2); const { me, sides: [, a] } = ref; game.hud.toast('nada', 9);
    ref.match.push(me.team, a.team, false, true); play.step(0.1); return ref.toast()`);
  assert.strictEqual(said, 'nada');
});
test('eclipse: avisa, escurece, some com quem está longe, e no máximo três faróis iluminam o chão', async () => {
  const r = await run(`ref.start(4); const { me, sides: [, a, b, c] } = ref, { eclipse } = ref.rules, wait = CONFIG.eclipse_wait.value * 4;
    const T = LUA.tune, keys = () => document.getElementById('prompts').textContent, radio = () => play.state().radio;
    const people = () => ref.rules.signs().filter(s => s.kind === 'person').length;
    const daylight = () => +game.sunshine().sun.power.toFixed(2);
    ref.put(me, me, 3, 4); ref.put(a, me, 5, -14); ref.put(b, me, -8, -20); ref.put(c, me, 12, -20); play.step(0.3);
    const before = { people: people(), light: daylight(), keys: keys() };
    eclipse.clock = wait - T.eclipse_glide - 0.1; play.step(1); const soon = radio();
    eclipse.clock = wait + T.eclipse_fade - 0.1; play.step(0.5);
    const dark = { people: people(), light: daylight(), keys: keys(), said: ref.toast() };
    for (const s of ref.sides) s.body.lamp = true; play.step(0.2);
    const lamps = [game.mode.lamps.length, game.mode.flares.length], mine = keys();
    eclipse.clock = wait + T.eclipse_fade * 2 + T.eclipse_total + 0.1; play.step(1);
    return { before, soon, dark, lamps, mine, after: { people: people(), light: daylight() } }`);
  assert.deepStrictEqual([r.before.people, r.dark.people, r.after.people], [3, 0, 3]);
  assert.ok(r.dark.light < r.before.light * 0.08 && r.dark.light > 0, `luz ${r.before.light} -> ${r.dark.light}`);
  assert.strictEqual(r.after.light, r.before.light);
  assert.match(r.soon, /indo para a frente do Sol/);
  assert.strictEqual(r.dark.said, 'Eclipse total');
  assert.ok(!/farol/.test(r.before.keys));
  assert.match(r.dark.keys, /Acender o farol/);
  assert.match(r.mine, /sumir no escuro/);
  assert.deepStrictEqual(r.lamps, [3, 4]);
});
test('a partida acaba no escuro: a festa é de dia', async () => {
  const r = await run(`ref.start(2); const { me, sides: [, a] } = ref, { eclipse } = ref.rules, T = LUA.tune;
    eclipse.clock = T.eclipse_wait * 2 + T.eclipse_fade + 5; play.step(0.3); const dark = eclipse.dark; me.body.lamp = true;
    ref.put(me, me, 5, 1.5); ref.give(me, a); play.step(0.4); play.tap('KeyF'); play.step(8, [], () => ref.match.winner);
    play.step(8, [], g => g.modeName === 'finale'); play.step(0.5);
    return { dark, mode: game.modeName, light: game.sunshine().sun.seen, lamps: game.world.people.filter(p => p.lamp).length }`);
  assert.deepStrictEqual(r, { dark: true, mode: 'finale', light: 1, lamps: 0 });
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
