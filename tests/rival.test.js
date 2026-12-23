// PROTOTYPE - NOT FOR PRODUCTION
// Os adversários jogando entre si, sem ninguém: relevo, pedras, naves e corpos de verdade. Chegam, fincam a base,
// roubam, levam para casa e uma nação ganha. Ninguém trava, ninguém fica no chão para sempre, nada vira NaN.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, stage } = require('./stage.js');
const DT = 1 / 40, G = LUA.tune.gravity, RUSHING = ['found', 'steal', 'fetch', 'chase', 'repel', 'deliver'];

/**
 * Joga uma partida só de cérebros.
 * @param {number} n nações @param {{seed: number, limit: number, landed?: boolean, until?: (arena) => boolean, level?:
 * object}} o limit: segundos de jogo · landed: começam já no chão · level: item de CONFIG.levels
 */
function play(n, { seed, limit, landed = true, until = () => false, level }) {
  const world = stage({ stiff: true });
  world.showAstronaut = true;
  const nations = CONFIG.nations.slice(0, n), rng = new LUA.math.Rng(seed);
  const arena = new LUA.Arena({ world, nations, rng, bots: true, landed, level });
  const out = { arena, count: {}, crashes: 0, stuck: 0, lying: 0 }, still = arena.sides.map(() => 0), down = still.slice();
  for (out.time = 0; out.time < limit && !arena.match.winner && !until(arena); out.time += DT) {
    arena.update(DT, G);
    world.update(DT, out.time, [0, 0, 0]);
    for (const e of arena.match.events.splice(0)) out.count[e.type] = (out.count[e.type] || 0) + 1;
    arena.sides.forEach((side, i) => {
      const { body, brain, team } = side;
      side.steps = { ...side.steps, [brain.phase]: (side.steps || {})[brain.phase] || out.time };
      assert.ok(body.pos.every(Number.isFinite), `NaN: ${team.nation.id} aos ${out.time.toFixed(1)} s`);
      if (brain.phase !== 'play') return;
      const idle = RUSHING.includes(brain.plan.kind) && !body.fallen && !body.planting && !brain.stunt && body.walker.speed < 0.3;
      still[i] = idle ? still[i] + DT : 0;
      down[i] = body.fallen ? down[i] + DT : 0;
      out.stuck = Math.max(out.stuck, still[i]);
      out.lying = Math.max(out.lying, down[i]);
    });
  }
  return out;
}
const based = arena => arena.match.teams.every(t => t.base);
const report = (n, r) => console.log(`  ${n} nações, ${r.time.toFixed(0)} s: ${JSON.stringify(r.count)}, parado até `
  + `${r.stuck.toFixed(1)} s, no chão até ${r.lying.toFixed(1)} s`);

for (const n of [2, 4, 6]) test(`${n} nações: todas fincam a base longe umas das outras, atacam, e ninguém trava`, () => {
  const r = play(n, { seed: 20 + n, limit: 110 }), { teams, gap } = r.arena.match;
  report(n, r);
  assert.ok(based(r.arena), 'ficou nação sem base');
  teams.forEach((a, i) => teams.slice(i + 1).forEach(b => {
    assert.ok(Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1]) >= gap, 'bases coladas');
  }));
  assert.ok(r.count.take >= 1, 'ninguém atacou');
  assert.ok((r.count.catch || 0) + (r.count.push || 0) >= 1, 'ninguém defendeu, nem no encontrão nem no empurrão');
  assert.ok(r.stuck < 3, `parado ${r.stuck.toFixed(1)} s querendo correr`);
  assert.ok(r.lying < 9, `${r.lying.toFixed(1)} s no chão`);
});
test('chegam voando: cada nave pousa inteira na sua zona e a base sai em menos de um minuto e meio', () => {
  const r = play(4, { seed: 8, limit: 90, landed: false, until: based });
  report(4, r);
  assert.ok(based(r.arena), 'alguém não chegou');
  for (const { ship, zone, team } of r.arena.sides) {
    const { landed, crashed, pos } = ship.lander, off = Math.hypot(pos[0] - zone[0], pos[2] - zone[1]);
    assert.ok(landed && !crashed, 'nave perdida: ' + team.nation.id);
    assert.ok(off < 8, `${team.nation.id} pousou a ${off.toFixed(1)} m da zona`);
  }
});
test('uma partida chega ao fim, e quem ganha tem a meta de bandeiras em casa', () => {
  const r = play(3, { seed: 13, limit: 900 }), { match } = r.arena;
  report(3, r);
  assert.ok(match.winner, 'ninguém ganhou em 15 min');
  assert.ok(match.score(match.winner) >= match.goal);
});

// ---- dois lados de uma partida já com as bases fincadas, para ver um lance de perto
/** @returns {LUA.Arena} */
const founded = seed => play(2, { seed, limit: 60, until: based }).arena;
/** Deixa o tempo correr. @returns {object} quantas vezes aconteceu cada coisa */
function pass(arena, seconds, until = () => false) {
  const count = {};
  for (let t = 0; t < seconds && !until(); t += DT) {
    arena.update(DT, G);
    arena.world.update(DT, t, [0, 0, 0]);
    for (const e of arena.match.events.splice(0)) count[e.type] = (count[e.type] || 0) + 1;
  }
  return count;
}
// ---- níveis de dificuldade
const level = id => CONFIG.levels.find(l => l.id === id);
/** Uma corrida de 200 m em linha reta, com o fôlego de cada nível. @returns {{top: number, walk: number, mean: number}} */
function dash(id) {
  const world = stage({ stiff: true }), arena = new LUA.Arena({
    world, nations: CONFIG.nations.slice(0, 2), rng: new LUA.math.Rng(3), landed: true, level: level(id),
  }), { body, brain } = arena.sides[1], speeds = [];
  body.place(-30, 0, 0);
  brain.command = dt => { brain.breathe(dt); return brain.run([-30, -900]); };
  for (let t = 0; t < 60; t += DT) {
    body.update(DT, brain.command(DT), G);
    if (t > 3) speeds.push(body.walker.speed);
  }
  const slow = speeds.filter(v => v < LUA.tune.walk_speed * 1.2);
  return {
    top: Math.max(...speeds), walk: slow.length ? slow.sort((a, b) => a - b)[slow.length >> 1] : null,
    mean: speeds.reduce((a, b) => a + b) / speeds.length,
  };
}
test('em qualquer nível eles correm e andam na velocidade de quem joga: só o fôlego muda', () => {
  const T = LUA.tune, all = CONFIG.levels.map(l => ({ id: l.id, ...dash(l.id) }));
  for (const r of all) console.log(`  ${r.id}: correndo até ${r.top.toFixed(2)}, andando ${r.walk ? r.walk.toFixed(2) : 'nunca'}, média ${r.mean.toFixed(2)} m/s`);
  for (const r of all) {
    assert.ok(Math.abs(r.top - T.lope_speed) < 0.15, `${r.id} corre a ${r.top.toFixed(2)}`);
    if (r.walk) assert.ok(Math.abs(r.walk - T.walk_speed) < 0.1, `${r.id} anda a ${r.walk.toFixed(2)}`);
  }
  const [easy, normal, hard] = all;
  assert.ok(easy.mean < normal.mean - 0.3 && normal.mean < hard.mean - 0.2, 'os níveis não se distinguem na corrida');
  assert.strictEqual(hard.walk, null, 'no difícil ninguém cansa');
});
test('um dos adversários ataca muito mais que os outros, menos no fácil, em que todos descansam bastante', () => {
  const rests = id => {
    const nations = CONFIG.nations.slice(0, 4);
    const arena = new LUA.Arena({ world: stage({ stiff: true }), nations, rng: new LUA.math.Rng(9), landed: true, jeep: false, level: level(id) });
    return arena.sides.slice(1).map(s => s.brain.temper.rest / level(id).rest).sort((a, b) => a - b);
  };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(rests);
  assert.ok(easy[0] >= 30, `no fácil um descansa só ${easy[0].toFixed(0)} s`);
  for (const r of [normal, hard]) assert.ok(r[0] < 17 && r[1] >= 30, r.map(t => t.toFixed(0)).join(', '));
});
test('quanto mais fácil o nível, mais tarde eles pousam, e a escada nunca passa do que você consegue', () => {
  const time = ['easy', 'normal', 'hard'].map(id => {
    const r = play(3, { seed: 8, limit: 170, landed: false, until: a => a.sides.every(s => s.brain.phase === 'play'), level: level(id) });
    const pace = r.arena.sides.map(s => s.ship.ladder().total / (s.steps.play - s.steps.climb));
    return { id, landed: Math.min(...r.arena.sides.map(s => s.steps.climb)), ladder: Math.max(...pace) };
  });
  for (const t of time) console.log(`  ${t.id}: primeira nave no chão aos ${t.landed.toFixed(0)} s, escada a ${t.ladder.toFixed(2)} m/s`);
  assert.ok(time[0].landed > time[1].landed + 5 && time[1].landed > time[2].landed + 3);
  const { climb_speed: calm, climb_hurry: hurry } = LUA.tune;
  assert.ok(time[0].ladder <= calm && time[1].ladder <= calm && time[2].ladder <= calm * hurry, 'desceu mais rápido do que dá');
});

test('quem ficou preso dá um passo para o lado e, quando ele termina, segue para onde ia', () => {
  const arena = founded(5), { body, brain } = arena.sides[0], [x, z] = arena.sides[1].team.base;
  body.place(...arena.center, 0);
  brain.run([x, z]);
  Object.assign(brain, { detour: { turn: 1.7, left: 0.05 }, step: 1 / 60 });
  const orders = Array.from({ length: 20 }, () => {
    brain.glance -= 1 / 60;
    return brain.run([x, z]);
  });
  assert.strictEqual(brain.detour, null, 'o desvio não terminou');
  const { move } = orders.at(-1), to = [x - body.pos[0], z - body.pos[2]];
  assert.ok((move[0] * to[0] + move[1] * to[1]) / Math.hypot(...to) > 0.7, 'não voltou ao rumo: ' + move);
});

test('preso, ele leva o mesmo tempo para sair de lado em qualquer tela, de 30 a 144 quadros por segundo', () => {
  const wait = fps => {
    const arena = founded(5), { body, brain } = arena.sides[0], piece = arena.match.pieces.find(p => p.home !== brain.team);
    body.place(...arena.center, 0);
    body.update = () => { }; // quer andar e não sai do lugar
    Object.assign(brain, { plan: { kind: 'steal', piece }, stunt: null, decide: () => { } });
    brain.wheels.keen = false; // a pé
    let time = 0;
    for (; !brain.detour && time < 6; time += 1 / fps) brain.play(1 / fps, G);
    return time;
  };
  const times = [30, 60, 144].map(wait), said = `${times.map(t => t.toFixed(2)).join(', ')} s`;
  assert.ok(times[1] < 3, 'nunca saiu de lado: ' + said);
  assert.ok(times.every(t => Math.abs(t - times[1]) < 0.1), said);
});

test('quem ainda procura lugar para a base e esbarra num ladrão não confunde os outros', () => {
  const world = stage({ stiff: true }), nations = CONFIG.nations.slice(0, 3);
  const arena = new LUA.Arena({ world, nations, rng: new LUA.math.Rng(4), bots: true, landed: true, jeep: false }), [a, b, c] = arena.sides;
  world.showAstronaut = true;
  for (const { team, design } of [a, b]) {
    const x = 60 * (team.index + 1), flag = new LUA.Flag({ pos: [x, world.terrain.height(x, -30), -30], yaw: 0, design, standing: true });
    flag.piece = Object.assign(arena.match.found(team, x, -30), { flag });
    world.flags.push(flag);
  }
  a.brain.update = (dt, g) => a.body.update(dt, LUA.still, g);
  a.body.place(0, -30, 0);
  b.body.place(0, -33.5, 0);
  c.body.place(0, -30.7, Math.PI);
  const prize = arena.match.pieces.find(p => p.owner === b.team);
  arena.match.take(a.team, prize);
  a.body.receive(prize.flag);
  for (let t = 0; t < 8; t += DT) arena.update(DT, G); // um erro num cérebro aparece aqui
  assert.ok(a.team.losses === 1 && !c.team.captures, 'o encontro não aconteceu');
});

/** Põe alguém a (dx, dz) metros do centro da base de `home`. */
const put = (side, home, dx, dz) => side.body.place(home.team.base[0] + dx, home.team.base[1] + dz, 0);

test('derrubado na beira do próprio círculo, levanta dentro dele e não finca a bandeira que perdeu', () => {
  const arena = founded(5), [a, b] = arena.sides, { match } = arena, prize = match.pieces.find(p => p.owner === b.team);
  put(a, a, 2, 0);
  put(b, a, 5, 0);
  match.take(a.team, prize);
  a.body.receive(prize.flag);
  a.brain.decide();
  assert.strictEqual(a.brain.plan.kind, 'deliver');
  arena.caught(b, a);
  assert.strictEqual(prize.carrier, b.team);
  pass(arena, 20, () => !a.body.fallen);
  const count = pass(arena, 2);
  assert.ok(!a.body.fallen && !count.deliver, 'fincou sem ter bandeira');
});
test('retomou a bandeira de quem insiste em roubar: não monta guarda em cima dele, parte para o contra-ataque', () => {
  const arena = founded(5), [a, b] = arena.sides, { match } = arena, mine = match.pieces.find(p => p.owner === b.team);
  /** Cai, levanta e volta direto para a base do outro, sem parar. */
  a.brain.update = (dt, g) => {
    const [x, z] = b.team.base, d = [x - a.body.pos[0], z - a.body.pos[2]], far = Math.hypot(...d), go = a.body.fallen || far > 2;
    a.body.update(dt, { move: go ? d.map(v => v / far) : [0, 0], run: true, jump: false }, g);
  };
  b.brain.temper.daring = 1;
  put(a, b, 12, 0);
  put(b, b, 15, 0);
  match.take(a.team, mine);
  a.body.receive(mine.flag);
  arena.caught(b, a);
  pass(arena, 15, () => mine.home);
  assert.strictEqual(mine.home, b.team, 'não levou a bandeira de volta para casa');
  const { catches } = b.team;
  pass(arena, 15);
  assert.strictEqual(b.team.catches, catches, 'ficou derrubando quem mal levantou');
  assert.ok((b.brain.plan.piece || b.team.load).owner === a.team, 'não foi atrás da bandeira do outro');
});
test('a base tranca enquanto alguém arranca uma bandeira dela: a mão solta, e a bandeira fica', () => {
  const arena = founded(5), [a, b] = arena.sides, { match } = arena, mine = match.pieces.find(p => p.owner === a.team);
  match.goal = 9;
  for (const s of [a, b]) s.brain.update = (dt, g) => s.body.update(dt, LUA.still, g);
  put(a, a, 6, 0);
  put(b, a, 0, 0.44);
  b.body.uproot(mine.flag);
  pass(arena, 0.6);
  assert.ok(b.body.flag && mine.flag.tug, 'não chegou a arrancar');
  match.deliver(Object.assign(a.team, { load: { owner: b.team, carrier: a.team, home: null, flag: null } }));
  pass(arena, 2);
  assert.deepStrictEqual([mine.home, b.team.load, b.body.flag, mine.flag.standing], [a.team, null, null, true]);
});
