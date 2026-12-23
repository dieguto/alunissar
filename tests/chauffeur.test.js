// PROTOTYPE - NOT FOR PRODUCTION
// Os adversários e o jipe: quem se lembra dele vai buscá-lo, rouba e volta de jipe; quem não se lembra vai a pé; a manobra
// tira o jipe de um canto; e quem está a pé vê o jipe chegando e pula.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, stage, duel } = require('./stage.js');
const V = LUA.v3, DT = 1 / 60, G = LUA.tune.gravity, FLAT = { height: () => 0, normal: () => [0, 1, 0] };
const NORMAL = CONFIG.levels.find(l => l.id === 'normal');

/** Uma arena de duas nações com as zonas de pouso a `apart` metros. */
function wide(apart, level) {
  const world = stage({ stiff: true }), side = CONFIG.arena_side, usual = side.value;
  side.value = apart;
  const arena = new LUA.Arena({
    world, nations: CONFIG.nations.slice(0, 2), rng: new LUA.math.Rng(4), landed: true, bots: true, level: { ...NORMAL, ...level },
  });
  side.value = usual;
  world.showAstronaut = true;
  return { world, arena };
}

/**
 * Duas nações a 140 m, cada uma já com a sua base e o jipe no meio do caminho. Só a primeira joga; a outra fica parada, longe
 * da bandeira dela.
 * @param {number} drive chance de se lembrar do jipe
 */
function raid(drive) {
  const { world, arena } = wide(140, { drive });
  const { match, garage } = arena, [a, b] = arena.sides, out = { arena, a, b, garage, match, rides: 0, by: new Set(), time: 0 };
  const run = (limit, until) => {
    for (const end = out.time + limit; out.time < end && !until(); out.time += DT) {
      arena.update(DT, G);
      world.waveFlags(DT, G);
      for (const e of match.events.splice(0)) if (e.type === 'jeep') out.rides++;
      if (garage.driver) out.by.add(garage.driver.brain.plan.kind);
    }
    return until();
  };
  assert.ok(run(60, () => match.teams.every(t => t.base)), 'alguém ficou sem base');
  const [x, z] = b.team.base, [ox, oz] = arena.outward(b.team.base);
  b.brain.update = (dt, g) => b.body.update(dt, LUA.still, g);
  b.body.place(x + ox * 45, z + oz * 45, 0);
  a.brain.rest = 0;
  const began = out.time;
  assert.ok(run(90, () => match.winner), 'não trouxe a bandeira em um minuto e meio');
  assert.ok(match.winner === a.team);
  return { ...out, spent: out.time - began };
}

test('quem se lembra do jipe busca ele, rouba a bandeira e volta dirigindo; quem não se lembra vai a pé', () => {
  const wheels = raid(1), feet = raid(0);
  console.log(`  de jipe: ${wheels.spent.toFixed(1)} s, ${wheels.rides} vez(es) no banco; a pé: ${feet.spent.toFixed(1)} s`);
  assert.ok(wheels.rides >= 1 && wheels.by.has('steal'), 'não usou o jipe para roubar');
  assert.ok(wheels.by.has('deliver'), 'voltou a pé com o jipe ali do lado');
  assert.strictEqual(feet.rides, 0, 'subiu no jipe com chance zero');
  assert.ok(wheels.spent < feet.spent, 'o jipe não poupou tempo nem com as bases longe');
});

test('quem dirige desce antes de pôr as mãos na bandeira', () => {
  const d = duel({ jeep: true }), { arena, a, b } = d, { garage } = arena;
  const [x, z] = arena.center;
  b.team.base = [x + 40, z];
  garage.jeep.park(x, z, -Math.PI / 2);
  a.body.place(x, z + 3, 0);
  garage.claim(a, garage.nearest(a.body));
  const { brain } = a, piece = { owner: b.team, home: b.team, flag: { foot: [x + 40, 0, z], pos: [x + 40, 0, z] }, carrier: null };
  brain.decide = () => { };
  brain.plan = { kind: 'steal', piece, score: 1 };
  d.orders.set(a, () => brain.wheels.command(DT) || LUA.still);
  assert.ok(d.run(30, () => !a.body.ride && a.body.walker.grounded) !== null, 'não desceu');
  const far = Math.hypot(a.body.pos[0] - x - 40, a.body.pos[2] - z);
  console.log(`  desceu a ${far.toFixed(1)} m da bandeira`);
  assert.ok(far > 1 && far < 7, `desceu a ${far.toFixed(1)} m`);
});

/** Leva um jipe até um ponto, com obstáculos. @returns {{time: number, hits: number, flips: number}} */
function trip(yaw, to, blocks, limit = 40) {
  const solids = blocks.map(b => ({ y: 0.6, ...b })), rover = new LUA.Rover({ ground: FLAT, solids: () => solids }).place(0, 0, yaw);
  const driver = new LUA.Driver(rover, () => blocks);
  let hits = 0, time = 0;
  for (; time < limit; time += DT) {
    const order = driver.drive(DT, to, { stop: 2 });
    rover.update(DT, order, G);
    hits += rover.hits.filter(h => h.rock && h.speed > 1).length;
    if (driver.there && Math.hypot(rover.vel[0], rover.vel[2]) < 0.5) break;
  }
  return { time, hits, off: Math.hypot(rover.p[0] - to[0], rover.p[2] - to[1]) };
}

test('com a frente presa entre pedras e o destino atrás, sai de ré e chega', () => {
  // um beco de três pedras, aberto só para trás (+Z), e o destino para trás e para o lado
  const nook = [{ x: 0, z: -3.6, r: 1.2 }, { x: -2.9, z: -2.4, r: 1.1 }, { x: 2.9, z: -2.4, r: 1.1 }];
  for (const x of [-22, 0, 22]) {
    const r = trip(0, [x, 24], nook);
    console.log(`  destino a ${x} m de lado: ${r.time.toFixed(1)} s, ${r.hits} batidas`);
    assert.ok(r.off < 9.5, `parou a ${r.off.toFixed(1)} m do destino`);
    assert.ok(r.time < 22, `levou ${r.time.toFixed(1)} s`);
    assert.strictEqual(r.hits, 0, 'bateu nas pedras');
  }
});

test('em campo aberto, virado para qualquer lado, ele chega sem ficar indo e voltando', () => {
  for (let k = 0; k < 8; k++) {
    const r = trip(k * Math.PI / 4, [0, -45], []);
    assert.ok(r.off < 9.5 && r.time < 18, `saindo a ${k * 45}°: ${r.time.toFixed(1)} s, parou a ${r.off.toFixed(1)} m`);
  }
});

test('só se assusta com o jipe quem está no caminho dele', () => {
  const { arena, a, b } = duel({ jeep: true }), { garage } = arena, { jeep } = garage, [x, z] = arena.center;
  jeep.park(x, z, 0);
  const at = (dx, dz) => {
    b.body.place(x + dx, z + dz, 0);
    return garage.menace(b.body, 3);
  };
  assert.strictEqual(at(0, -10), null, 'assustou parado');
  jeep.rover.vel = [0, 0, -9];
  assert.ok(at(0, -10), 'não viu o jipe vindo de frente');
  assert.strictEqual(at(0, 10), null, 'assustou depois que ele passou');
  assert.strictEqual(at(8, -10), null, 'assustou de longe do caminho');
  assert.strictEqual(at(0, -40), null, 'assustou cedo demais');
  jeep.driver = a.body;
  a.body.place(x, z - 10, 0);
  assert.strictEqual(garage.menace(a.body, 3), null, 'assustou quem dirige');
  jeep.driver = null;
});

test('quem tem coragem pula por cima do jipe que vem de frente, e ele passa por baixo', () => {
  let over = 0, hit = 0;
  for (const speed of [8, 10]) for (const gap of [20, 30, 36, 42]) {
    const d = duel({ jeep: true }), { arena, a, b } = d, { garage } = arena, [x, z] = arena.center, { brain } = b;
    garage.jeep.park(x, z, 0);
    garage.claim(a, 1);
    b.team.out = true;
    b.body.place(x, z - gap, Math.PI);
    brain.temper.daring = 1;
    brain.nerve = null;
    d.orders.set(a, () => ({ ...LUA.still, wheel: { gas: 0, steer: 0, brake: 0, hand: false } }));
    // corre de encontro ao jipe, sem desviar para os lados: aqui só interessa o pulo
    d.orders.set(b, () => {
      const car = brain.car();
      brain.leap(car ? [car] : []);
      brain.hop = Math.max(0, brain.hop - DT);
      return { move: [0, 1], run: true, jump: brain.hop > 0 };
    });
    d.run(1, () => a.body.ride.seated);
    d.run(9, () => {
      garage.jeep.rover.vel = [0, garage.jeep.rover.vel[1], -speed];
      return b.body.fallen || V.sub(b.body.pos, garage.jeep.pos)[2] > 3;
    });
    if (b.body.fallen) hit++; else over++;
  }
  console.log(`  pulou por cima ${over} vezes, foi atropelado ${hit}`);
  assert.ok(over >= 6, `só escapou ${over} vezes em 8`);
});

test('de guarda e parado, quem percebe a tempo pula o jipe que mira nele; no fácil percebe tarde, e sem coragem não pula', () => {
  /** O jipe sai do meio da arena a 34 m de quem está de guarda e corrige o rumo até o fim. @returns {boolean} atropelou */
  const pass = (level, daring, top, way) => {
    const d = duel({ jeep: true, level }), { arena, a, b } = d, { garage } = arena, { jeep } = garage, { brain, body } = b;
    const u = [Math.sin(way), Math.cos(way)], home = arena.center.map((c, i) => c + u[i] * 34);
    jeep.park(...arena.center, Math.atan2(-u[0], -u[1]));
    garage.claim(a, 1);
    b.team.base = home;
    body.place(...home, 0);
    Object.assign(brain, { phase: 'play', plan: { kind: 'guard', score: 1 }, decide: () => { }, post: { at: home, left: 99 }, update: brain.play });
    brain.temper.daring = daring;
    const wheel = new LUA.Driver(jeep.rover, () => []), gap = () => Math.hypot(body.pos[0] - jeep.pos[0], body.pos[2] - jeep.pos[2]);
    d.orders.set(a, () => {
      const { vel } = body.walker, lead = Math.min(1.2, gap() / Math.max(jeep.speed, 2));
      return { ...LUA.still, wheel: wheel.drive(DT, [body.pos[0] + vel[0] * lead, body.pos[2] + vel[2] * lead], { rush: true, top }) };
    });
    d.run(1, () => a.body.ride.seated);
    let least = Infinity;
    d.run(16, () => {
      least = Math.min(least, gap());
      return body.fallen || gap() > least + 3; // passou dele
    });
    return body.fallen;
  };
  const [easy, normal, hard] = CONFIG.levels, hits = (level, daring) => {
    let hit = 0;
    for (const top of [6, 9]) for (const way of [2, 4]) if (pass(level, daring, top, way * Math.PI / 8)) hit++;
    return hit;
  };
  assert.strictEqual(hits(hard, 1), 0, 'no difícil, com coragem, foi atropelado');
  assert.strictEqual(hits(normal, 1), 0, 'no normal, com coragem, foi atropelado');
  assert.strictEqual(hits(easy, 1), 4, 'no fácil percebeu cedo demais');
  assert.strictEqual(hits(hard, 0), 4, 'escapou sem pular de quem mira nele');
});
