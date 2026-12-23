// PROTOTYPE - NOT FOR PRODUCTION
// Caramelo de guarda: senta ao lado das bandeiras, late quando entra alguém, derruba quem vai embora com uma, recarrega,
// não sai de perto da base e perde o interesse em quem jogou a bandeira longe.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, duel, found, rob } = require('./stage.js');
const T = LUA.tune, DT = 1 / 60, G = T.gravity, STILL = LUA.still;

/** Minha base com o Caramelo de guarda nela, e o adversário `b` a (dx, dz) metros do centro. */
function yard({ dx = 0.6, dz = 0.6, on = true } = {}) {
  const d = duel({ gap: 30 }), { guard } = d.arena, dog = d.world.robot, { team } = d.a;
  found(d);
  Object.assign(dog, { state: 'free', fold: 0 });
  let barks = 0;
  dog.bark = () => barks++;
  const run = (seconds, each = () => { }) => d.run(seconds, t => {
    dog.live(DT, guard.on ? { command: guard.order(DT) } : { target: dog.pos }, G);
    return each(t);
  });
  const home = p => Math.hypot(p[0] - team.base[0], p[2] - team.base[1]);
  if (on) assert.strictEqual(guard.toggle(), null);
  dog.place(...(guard.post || [team.base[0], team.base[1] + 3]), 0);
  d.put(d.b, team.base[0] + dx, team.base[1] + dz, -Math.PI / 2);
  return { ...d, run, guard, dog, home, barks: () => barks };
}
/**
 * O jipe, dirigido por `who` ('a' ou 'b') a `speed` m/s, chega no Caramelo, que está a `off` m do meio do caminho e a 9 m dali.
 * @returns {{time: number, down: boolean, dog: object}} time: por quantos segundos seguidos ele viaja no bico do jipe · down: foi derrubado?
 */
function overrun(who, speed, off, { on = false, daze = 0 } = {}) {
  const y = duel({ jeep: true }), { arena, world } = y, { garage } = arena, { jeep } = garage, { rover } = jeep, [x, z] = arena.center;
  const dog = world.robot, driver = y[who], other = y[who === 'a' ? 'b' : 'a'];
  Object.assign(dog, { state: 'free', fold: 0, bark: () => { } });
  y.a.team.base = [x + 9, z + off];
  y.put(other, x + 9, z + 5);
  if (on) arena.guard.toggle();
  jeep.park(x, z, -Math.PI / 2);
  garage.claim(driver, 1);
  y.orders.set(driver, () => ({ ...STILL, wheel: { gas: speed < T.jeep_hit ? 0 : 1, steer: 0, brake: 0, hand: false } }));
  y.run(1, () => driver.body.ride.seated);
  dog.place(x + 9, z + off, 0);
  dog.daze = daze;
  let last = null, now = 0, time = 0, down = false;
  y.run(5, t => {
    if (t < 9 / speed - 0.4) rover.vel = [speed, rover.vel[1], 0]; // já chega embalado
    dog.live(DT, on ? { command: { ...STILL, face: 0 } } : { target: [x + 9, 0, z + 5] }, G);
    const at = [...dog.pos], l = jeep.local(at), apart = last ? Math.hypot((at[0] - last[0]) / DT - rover.vel[0], (at[2] - last[2]) / DT - rover.vel[2]) : 99;
    last = at;
    now = Math.abs(l[0]) < 1.5 && Math.abs(l[2]) < 2.6 && apart < 1.5 ? now + DT : 0;
    time = Math.max(time, now);
    down = down || dog.daze > 0;
  });
  return { time, down, dog };
}

test('jipe que gira sem sair do lugar não manda o Caramelo para o infinito', () => {
  const { arena: { garage }, world: { robot: dog } } = duel({ jeep: true }), { jeep: { rover } } = garage, [x, , z] = rover.point([-1.2, 0, -1.7]);
  Object.assign(dog, { state: 'free', fold: 0 });
  dog.place(x, z, 0);
  Object.assign(rover, { vel: [0, 0, 0], spin: [0, 2, 0] });
  garage.shoo();
  assert.ok(dog.walker.vel.every(Number.isFinite), 'velocidade ' + dog.walker.vel);
});

/** `b` arranca a minha bandeira e corre para o leste, onde fica a base dele. */
function steal(y) {
  const piece = y.arena.match.pieces.find(p => p.owner === y.a.team);
  y.arena.match.take(y.b.team, piece);
  y.b.body.receive(piece.flag);
  y.orders.set(y.b, () => ({ move: [1, 0], run: true, jump: false }));
  return piece;
}
const bites = y => y.seen.filter(e => e.type === 'catch' && e.dog);

test('sem base não há o que guardar; com base, ele escolhe um lugar livre ao lado das bandeiras', () => {
  const d = duel({ gap: 30 });
  assert.strictEqual(d.arena.guard.toggle(), 'noBase');
  const y = yard({ dx: 40 }), { post } = y.guard;
  assert.ok(y.home([post[0], 0, post[1]]) < 4 && y.world.flags.every(f => Math.hypot(f.foot[0] - post[0], f.foot[2] - post[1]) > 1.2));
  y.dog.place(post[0] + 30, post[1] + 12, 0);
  const time = y.run(20, () => Math.hypot(y.dog.pos[0] - post[0], y.dog.pos[2] - post[1]) < 0.6);
  assert.ok(time > 3 && time < 12, 'não chegou ao posto');
  y.run(6);
  assert.ok(y.dog.walker.speed < 0.05 && y.dog.mood().mood === 'rest', 'não sentou');
});
test('quem vai embora com a bandeira é derrubado perto da base, e ela fica no chão', () => {
  const y = yard();
  y.run(1);
  const piece = steal(y), time = y.run(12, () => bites(y).length > 0);
  assert.ok(time !== null, 'deixou fugir');
  console.log(`  derrubou em ${time.toFixed(1)} s, a ${y.home(y.b.body.pos).toFixed(1)} m do centro da base`);
  assert.ok(y.b.body.fallen && !piece.carrier && !y.b.team.load && !y.a.team.load);
  assert.ok(time > 0.6, 'nem deu tempo de sair'); // o dono ainda tem o que fazer
  assert.ok(y.home(y.b.body.pos) < T.guard_range);
  y.run(4);
  assert.ok(piece.flag.fall && y.home(piece.flag.foot) < T.guard_range + 2);
});
test('com o dono no jipe, ele salta de lado antes de ser pego e nunca viaja no bico', () => {
  for (const speed of [2, 5, 9]) for (const off of [-0.6, 0, 0.6]) for (const on of [true, false]) {
    const { time, down } = overrun('a', speed, off, { on });
    assert.ok(time < 0.7, `a ${speed} m/s e ${off} m do meio, foi ${time.toFixed(1)} s no bico`);
    assert.ok(!down, 'o dono o atropelou');
  }
});
test('de guarda, ele não larga o posto por causa do jipe de um rival: é derrubado e sai do caminho', () => {
  const { time, down } = overrun('b', 8, 0, { on: true });
  assert.ok(down, 'escapou de graça');
  assert.ok(time < 0.7, `foi ${time.toFixed(1)} s no bico`);
});
test('tonto no chão, ele também não é levado pelo jipe', () => {
  for (const speed of [4, 8]) {
    const { time } = overrun('b', speed, 0.2, { on: true, daze: 4 });
    assert.ok(time < 0.7, `a ${speed} m/s, foi ${time.toFixed(1)} s no bico`);
  }
});
test('depois de uma investida ele só late até recarregar, e aí volta a morder', () => {
  const y = yard();
  steal(y);
  y.run(12, () => bites(y).length > 0);
  assert.ok(!y.guard.ready && Math.abs(y.guard.rest - T.guard_charge) < 0.1);
  y.orders.delete(y.b);
  y.run(T.guard_charge - 8, () => { y.b.body.fallen && y.orders.set(y.b, () => ({ ...STILL, move: [0, -1] })); });
  y.orders.delete(y.b);
  const again = () => {
    const piece = y.arena.match.pieces.find(p => p.owner === y.a.team);
    if (piece.carrier) y.arena.match.drop(y.b.team);
    piece.home = y.a.team;
    y.put(y.b, y.a.team.base[0] + 0.6, y.a.team.base[1] + 0.6);
    y.dog.place(...y.guard.post, 0);
    y.run(0.2);
    steal(y);
    return y.run(5, () => bites(y).length > 1);
  };
  const heard = y.barks();
  assert.strictEqual(again(), null, 'mordeu sem bateria');
  assert.ok(y.barks() > heard, 'nem latiu');
  y.run(4);
  assert.ok(y.guard.ready);
  assert.ok(again() !== null, 'recarregado, não mordeu');
});
test('quem só passa por ali ouve latido e mais nada; e ele não late sem parar', () => {
  const y = yard({ dx: 20, dz: 0 });
  y.run(5);
  assert.strictEqual(y.barks(), 0, 'latiu para quem está longe');
  y.put(y.b, y.a.team.base[0] + 5, y.a.team.base[1]);
  y.run(30);
  assert.ok(y.barks() >= 2 && y.barks() <= 3, y.barks() + ' latidos');
  assert.ok(!bites(y).length && Math.hypot(y.dog.pos[0] - y.guard.post[0], y.dog.pos[2] - y.guard.post[1]) < 0.8);
});
test('longe demais ele desiste e volta para o posto; e quem jogou a bandeira não interessa mais', () => {
  const y = yard({ dx: 11, dz: 0 });
  y.run(0.5);
  y.dog.place(y.a.team.base[0] - 12, y.a.team.base[1], 0); // atrasado: não alcança a tempo
  steal(y);
  let far = 0;
  y.run(30, () => { far = Math.max(far, y.home(y.dog.pos)); });
  assert.ok(!bites(y).length && far < T.guard_range + 2, `foi até ${far.toFixed(0)} m`);
  assert.ok(y.home(y.dog.pos) < 4.5, 'não voltou');
  assert.strictEqual(y.guard.charge, 1);

  const z = yard({ dx: 6, dz: 0 });
  z.run(0.3);
  steal(z);
  z.run(0.2);
  assert.ok(z.guard.prey === z.b);
  z.arena.match.toss(z.b.team);
  z.b.body.load = null;
  z.run(0.1);
  assert.strictEqual(z.guard.prey, null);
});
test('o cérebro dos adversários conta com ele: a base guardada rende menos, a mais ousada das nações ainda arrisca', () => {
  const y = yard({ dx: 40, dz: 0, on: false }), { brain } = y.b, piece = y.arena.match.pieces.find(p => p.owner === y.a.team);
  const worth = daring => {
    brain.temper.daring = daring;
    return brain.weigh(piece).score;
  };
  const alone = [0, 1].map(worth);
  y.guard.toggle();
  const kept = [0, 1].map(worth), ratio = kept.map((v, i) => v / alone[i]);
  console.log(`  vale ${ratio.map(r => (r * 100).toFixed(0) + '%').join(' (medroso) e ')} (ousado) do que valia`);
  assert.ok(ratio[0] < 0.5 && ratio[1] > 0.7 && ratio[1] < 1);
  y.guard.bit();
  assert.strictEqual(worth(0), alone[0], 'sem bateria ele não assusta');
});
