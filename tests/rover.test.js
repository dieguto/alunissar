// PROTOTYPE - NOT FOR PRODUCTION
// O jipe como corpo rígido: assenta nas molas, anda, freia e vira só até onde o atrito deixa, derrapa e se recupera, bate,
// capota e desvira. Num chão liso as contas têm resposta conhecida; no relevo de verdade vale não enlouquecer.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/world/rocks.js', 'js/world/surface.js', 'js/render/renderer.js', 'js/game/world.js', 'js/game/steer.js',
  'js/actors/rigid.js', 'js/actors/rover.js', 'js/game/drive.js'
);
const V = LUA.v3, Q = LUA.quat, T = LUA.tune, { DEG } = LUA.math, DT = 1 / 60, G = T.gravity, { SHAPE, BALLS, HOLD } = LUA.Rover;
const flat = { height: () => 0, normal: () => [0, 1, 0] };
/** Rampa que sobe para o norte. */
const ramp = angle => ({ height: (x, z) => -z * Math.tan(angle), normal: () => [0, Math.cos(angle), Math.sin(angle)] });
const pedal = (gas = 0, steer = 0, brake = 0, hand = false) => ({ gas, steer, brake, hand });
const parked = (ground = flat, solids) => new LUA.Rover({ ground, solids }).place(0, 0, 0);
const run = (rover, seconds, order, each = () => { }) => {
  for (let t = 0; t < seconds; t += DT) {
    rover.update(DT, typeof order === 'function' ? order(t) : order, G);
    if (each(t) === true) return t;
  }
  return seconds;
};
/** Um jipe já a `speed` m/s numa reta. */
const rolling = (speed, ground, solids) => {
  const rover = parked(ground, solids);
  run(rover, 30, pedal(1), () => rover.pace >= speed);
  return rover;
};
/** O quanto a lataria está dentro do chão, m. */
const sunk = rover => Math.max(...BALLS.map(b => {
  const c = rover.point(b.at);
  return b.r - (c[1] - rover.ground.height(c[0], c[2]));
}));

test('estacionado: assenta nas quatro molas, dorme, e não escorrega nem na ladeira', () => {
  const rover = parked();
  assert.ok(rover.asleep && Math.abs(rover.p[1]) < 0.01, `raiz a ${rover.p[1]}`);
  for (const w of rover.wheels) assert.ok(Math.abs(w.travel) < 0.01);
  const steep = parked(ramp(22 * DEG)), from = steep.p;
  steep.asleep = false;
  run(steep, 6, pedal(0, 0, 1));
  assert.ok(V.dist(from, steep.p) < 0.05, `andou ${V.dist(from, steep.p).toFixed(2)} m`);
});

test('reta: chega à velocidade máxima e não passa dela', () => {
  const rover = parked(), time = run(rover, 30, pedal(1), () => rover.pace > T.jeep_top * 0.95);
  assert.ok(time > T.jeep_top * 0.95 / T.jeep_accel * 0.95 && time < 9, `${time.toFixed(1)} s`);
  run(rover, 5, pedal(1));
  assert.ok(rover.pace <= T.jeep_top * 1.01 && rover.pace > T.jeep_top * 0.97);
  assert.ok(Math.abs(rover.p[0]) < 0.05 && Math.abs(rover.yaw) < 0.01, 'saiu da reta');
  const back = parked();
  run(back, 6, pedal(-1));
  assert.ok(Math.abs(back.pace + T.jeep_back) < 0.1);
});

test('freada: a distância é a que o atrito permite', () => {
  const rover = rolling(9), from = rover.p, v = rover.pace;
  run(rover, 20, pedal(0, 0, 1), () => rover.speed < 0.05);
  const went = V.dist(from, rover.p), least = v * v / (2 * T.jeep_grip * G);
  assert.ok(went > least * 0.97 && went < least * 1.2, `${went.toFixed(1)} m; o atrito daria ${least.toFixed(1)}`);
});

test('curva: devagar o raio é o do esterço, e a 9 m/s não há curva mais fechada que a do atrito', () => {
  const radius = rover => Math.hypot(rover.vel[0], rover.vel[2]) / Math.abs(rover.spin[1]);
  const slow = parked();
  run(slow, 4, () => pedal(slow.pace < 1.2 ? 0.3 : 0, 1));
  const tight = SHAPE.axle / Math.tan(T.jeep_steer * DEG);
  assert.ok(Math.abs(radius(slow) - tight) < 0.25, `raio ${radius(slow).toFixed(2)}, esterço ${tight.toFixed(2)}`);
  assert.ok(slow.spin[1] < 0, 'volante para a direita vira para a direita');
  for (const steer of [0.5, 0.75, 1]) {
    const rover = rolling(9), before = Math.atan2(rover.vel[0], rover.vel[2]);
    run(rover, 1, pedal(1, steer));
    const bent = Math.abs(LUA.math.angle(before, Math.atan2(rover.vel[0], rover.vel[2])));
    assert.ok(bent * 9 < T.jeep_grip * G * 1.05, `${steer}: ${(bent * 9).toFixed(2)} m/s²`);
  }
});

test('derrapagem: volante no fundo solta a traseira, soltar o volante a traz de volta, e o freio de mão roda', () => {
  const rover = rolling(10);
  let most = 0;
  run(rover, 4, pedal(1, 1), () => { most = Math.max(most, Math.abs(rover.drift)); });
  assert.ok(most > 15 * DEG && most < 60 * DEG, `${(most / DEG).toFixed(0)}°`);
  run(rover, 1.5, pedal(1));
  assert.ok(Math.abs(rover.drift) < 4 * DEG, `ainda ${(rover.drift / DEG).toFixed(0)}°`);
  const calm = rolling(10);
  run(calm, 4, pedal(1, 0.5));
  assert.ok(Math.abs(calm.drift) < 5 * DEG, 'com meio volante não derrapa');
  const spun = rolling(10), yaw = spun.yaw;
  run(spun, 1.5, pedal(0, 1, 0, true));
  assert.ok(Math.abs(LUA.math.angle(yaw, spun.yaw)) > 45 * DEG, `rodou ${(LUA.math.angle(yaw, spun.yaw) / DEG).toFixed(0)}°`);
  assert.ok(spun.up[1] > 0.95, 'no plano ele escorrega antes de tombar');
});

test('bate numa pedra grande: para, não entra nela, e a batida é contada', () => {
  const rock = { x: 0.3, y: 0.5, z: -60, r: 1.2 }, rover = rolling(8, flat, () => [rock]);
  let deepest = 0, hit = 0;
  run(rover, 8, pedal(1), () => {
    for (const b of BALLS) deepest = Math.max(deepest, b.r + rock.r - V.dist(rover.point(b.at), [rock.x, rock.y, rock.z]));
    for (const h of rover.hits) if (h.rock === rock) hit = Math.max(hit, h.speed);
  });
  assert.ok(hit > 5, `batida de ${hit.toFixed(1)} m/s`);
  assert.ok(deepest < 0.15, `entrou ${deepest.toFixed(2)} m`);
  assert.ok(rover.p.every(Number.isFinite));
});

test('pedra baixa não barra: a roda passa por cima', () => {
  const rover = rolling(3, flat, () => [{ x: SHAPE.half, y: 0.02, z: -14, r: 0.3 }]);
  let lift = 0;
  run(rover, 6, () => pedal(rover.pace < 3 ? 0.4 : 0), () => { lift = Math.max(lift, rover.wheels[1].foot[1]); });
  assert.ok(rover.p[2] < -20, `parou em ${rover.p[2].toFixed(1)}`);
  assert.ok(lift > 0.2, `a roda subiu ${lift.toFixed(2)} m`);
});

test('de lado: para deitado, ninguém fica no banco, e desvirar o põe nas rodas sem atravessar o chão', () => {
  const rover = parked();
  Object.assign(rover, { q: Q.z(80 * DEG), com: [0, 1.4, 0], asleep: false });
  run(rover, 8, HOLD);
  assert.ok(rover.tipped && rover.asleep, `prumo ${rover.up[1].toFixed(2)}`);
  assert.ok(sunk(rover) < 0.06, `afundou ${sunk(rover).toFixed(2)}`);
  let deepest = 0;
  rover.right(1);
  run(rover, 1.5, HOLD, () => { deepest = Math.max(deepest, sunk(rover)); });
  assert.ok(!rover.tipped && rover.up[1] > 0.99);
  assert.ok(deepest < 0.06, `entrou ${deepest.toFixed(2)} m no chão`);
  run(rover, 2, HOLD);
  assert.ok(rover.asleep && Math.abs(rover.p[1]) < 0.02);
});

test('a viagem é a mesma a 30, 60 ou 144 quadros por segundo', () => {
  const ends = [30, 60, 144].map(fps => {
    const rover = parked();
    for (let i = 0; i < fps * 6; i++) rover.update(1 / fps, pedal(1, i > fps * 3 ? 0.6 : 0), G);
    return rover.p;
  });
  for (const p of ends) assert.ok(V.dist(p, ends[1]) < 0.6, ends.map(e => e.map(v => v.toFixed(1)).join()).join(' · '));
});

test('no relevo de verdade, com alguém que aperta tudo: nada vira infinito, nada afunda, e energia não sai do nada', () => {
  const terrain = load.terrain(LUA), rocks = LUA.World.rocks(terrain), ground = new LUA.Surface(terrain), rng = new LUA.math.Rng(3);
  const rover = new LUA.Rover({ ground, solids: (x, z, r) => rocks.solids(x, z, r) }).place(10, -40, 1);
  let order = pedal(1), deepest = 0, fastest = 0;
  run(rover, 60, t => {
    if (Math.floor(t * 60) % 50 === 0) order = pedal(rng.range(-0.4, 1), rng.range(-1, 1), rng.chance(0.1) ? 1 : 0, rng.chance(0.15));
    return order;
  }, () => {
    deepest = Math.max(deepest, sunk(rover));
    fastest = Math.max(fastest, rover.speed);
    if (rover.tipped && rover.speed < 0.5) rover.right(0.6);
  });
  assert.ok([...rover.com, ...rover.q, ...rover.vel, ...rover.spin].every(Number.isFinite));
  assert.ok(deepest < 0.3, `afundou ${deepest.toFixed(2)} m`);
  assert.ok(fastest < T.jeep_top * 1.6, `${fastest.toFixed(1)} m/s`);
});

test('quem dirige sozinho chega, para perto e desvia do que há no caminho', () => {
  const rocks = [{ x: 0, y: 0.8, z: -40, r: 2 }, { x: 3.5, y: 0.5, z: -44, r: 1.5 }], rover = parked(flat, () => rocks);
  const driver = new LUA.Driver(rover, () => rocks);
  let hit = false;
  const time = run(rover, 40, () => driver.drive(DT, [0, -90], { stop: 3 }), () => {
    hit = hit || rover.hits.some(h => h.rock);
    return driver.there && rover.speed < 0.3;
  });
  assert.ok(!hit, 'bateu');
  const left = Math.hypot(rover.p[0], rover.p[2] + 90);
  assert.ok(left < 5, `parou a ${left.toFixed(1)} m`);
  assert.ok(time < LUA.Driver.time(90) * 1.25, `${time.toFixed(1)} s; a conta dava ${LUA.Driver.time(90).toFixed(1)}`);
});
