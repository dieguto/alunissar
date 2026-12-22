// PROTOTYPE - NOT FOR PRODUCTION
// Os adversários jogando entre si, sem ninguém: relevo, pedras, naves e corpos de verdade. Chegam, fincam a base,
// roubam, levam para casa e uma nação ganha. Ninguém trava, ninguém fica no chão para sempre, nada vira NaN.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, stage } = require('./stage.js');
const DT = 1 / 40, G = LUA.tune.gravity, RUSHING = ['found', 'steal', 'fetch', 'chase', 'repel', 'deliver'];

/**
 * Joga uma partida só de cérebros.
 * @param {number} n nações @param {{seed: number, limit: number, landed?: boolean, until?: (arena) => boolean}} o
 *   limit: segundos de jogo · landed: começam já no chão
 */
function play(n, { seed, limit, landed = true, until = () => false }) {
  const world = stage({ stiff: true });
  world.showAstronaut = true;
  const arena = new LUA.Arena({ world, nations: CONFIG.nations.slice(0, n), rng: new LUA.math.Rng(seed), bots: true, landed });
  const out = { arena, count: {}, crashes: 0, stuck: 0, lying: 0 }, still = arena.sides.map(() => 0), down = still.slice();
  for (out.time = 0; out.time < limit && !arena.match.winner && !until(arena); out.time += DT) {
    arena.update(DT, G);
    world.update(DT, out.time, [0, 0, 0]);
    for (const e of arena.match.events.splice(0)) out.count[e.type] = (out.count[e.type] || 0) + 1;
    arena.sides.forEach(({ body, brain, team }, i) => {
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
  assert.ok(r.count.take >= 1 && r.count.catch >= 1, 'ninguém atacou ou ninguém defendeu');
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
