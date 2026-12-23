// PROTOTYPE - NOT FOR PRODUCTION
// Correr, dar mortal, cair e levantar: a física da Lua nos números e o corpo inteiro acima do chão, sem osso
// que dê tranco, em quedas sorteadas (com semente) para todos os lados.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/world/surface.js', 'js/actors/flag-designs.js', 'js/actors/walker.js', 'js/actors/foot.js',
  'js/actors/lander-model.js', 'js/actors/astronaut-model.js', 'js/actors/flip.js', 'js/actors/rigid.js', 'js/actors/tumble.js',
  'js/actors/astronaut-stunts.js', 'js/actors/robot-model.js', 'js/actors/flag.js', 'js/actors/push.js',
  'js/actors/crew.js'
);
const V = LUA.v3, Q = LUA.quat, T = LUA.tune, DT = 1 / 60, G = T.gravity, DEG = Math.PI / 180;
const FLAT = { height: () => 0, normal: () => [0, 1, 0], onRamp: () => false };
FLAT.terrain = FLAT;
const quiet = () => { };
const FX = { jump: quiet, landing: quiet, footfall: quiet, thud: quiet, whirl: quiet, drive: quiet, audio: { play: quiet } };
const hire = (surface = FLAT, solids = () => []) => new LUA.Astronaut({ surface, solids, fx: FX, object: {} }).place(0, 0, 0);
const NORTH = [0, -1], SOUTH = [0, 1], NONE = [0, 0];

// ---- pele: uma amostra dos vértices do traje, para saber se algo entrou no chão -----------------------------------
const SKIN = (() => {
  const { data, count } = LUA.AstronautBody.build(), f = new Float32Array(data), u = new Uint8Array(data), out = [];
  for (let i = 0; i < count; i += 7) {
    if (f[i * 11 + 1] > 1.7 && f[i * 11 + 2] > 0.25) continue; // a antena é um arame e dobra
    out.push({ p: [f[i * 11], f[i * 11 + 1], f[i * 11 + 2]], a: u[i * 44 + 40], b: u[i * 44 + 41], w: u[i * 44 + 42] / 255 });
  }
  return out;
})();
/** Quanto o ponto mais fundo do traje está abaixo do chão (m), e em que osso. */
function sink(rig, ground) {
  let worst = { deep: -Infinity };
  for (const v of SKIN) {
    const at = i => LUA.mat4.point(rig.world[i], V.sub(v.p, rig.at[i]));
    const p = v.w > 0 && v.a !== v.b ? V.lerp(at(v.a), at(v.b), v.w) : at(v.a);
    const deep = ground.height(p[0], p[2]) - p[1];
    if (deep > worst.deep) worst = { deep, bone: [...rig.names.keys()][v.a] };
  }
  return worst;
}
/** Giro de cada osso entre dois quadros, em graus. */
function jerk(a, b) {
  let most = 0;
  a.forEach((m, i) => {
    let trace = 0;
    for (let k = 0; k < 12; k++) if (k % 4 < 3) trace += m[k] * b[i][k];
    most = Math.max(most, Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) / DEG);
  });
  return most;
}

/** Pula segurando `hold` segundos e, `wait` segundos depois de sair do chão, aperta de novo por `press` segundos. */
function flip({ hold, wait, press, stick, walk = false }) {
  const man = hire(), seen = [];
  let t = 0, air = 0, left = false;
  if (walk) for (let k = 0; k < 4; k += DT) man.update(DT, { move: NORTH, run: true, jump: false }, G);
  for (; t < 12; t += DT) {
    const w = man.walker;
    if (w.leapt && !w.grounded) left = true;
    if (left) air += DT;
    const again = left && air > wait && air < wait + press;
    man.update(DT, {
      move: again || walk ? stick : NONE, run: walk, jump: !left && t < hold || again,
    }, G);
    seen.push(...man.events.splice(0));
    if (seen.some(e => e.type === 'landed' || e.type === 'fall')) break;
  }
  return { man, seen, end: seen[seen.length - 1] };
}

test('correr: arranca em poucas passadas, e nem arrancar nem parar passa do que a sola segura', () => {
  const w = new LUA.Walker({ terrain: FLAT, spec: LUA.astronautSpec() }).place(0, 0, 0);
  const run = { move: NORTH, run: true, jump: false }, stop = { move: NONE, run: false, jump: false };
  let strides = 0, time = 0, was = true;
  for (; w.speed < T.lope_speed * 0.97 && time < 10; time += DT) {
    w.update(DT, run, G);
    if (w.grounded && !was) strides++;
    was = w.grounded;
  }
  console.log(`  ${strides} passadas e ${time.toFixed(1)} s até ${T.lope_speed} m/s`);
  assert.ok(strides >= 2 && strides <= 4, 'passadas: ' + strides);
  // aceleração média: a sola não dá mais que atrito × gravidade, com folga para a primeira passada, que é andando
  assert.ok(T.lope_speed / time < T.traction * G * 1.15);
  for (let k = 0; k < 3; k += DT) w.update(DT, run, G);
  const from = w.pos[2];
  let still = 0;
  for (; w.speed > 0.05 && still < 10; still += DT) w.update(DT, stop, G);
  const far = from - w.pos[2];
  console.log(`  para em ${still.toFixed(1)} s e ${far.toFixed(1)} m`);
  assert.ok(far > 2 && far < 7, 'distância de parada: ' + far);
});
test('no ar a velocidade de lado quase não muda e o corpo não se vira sozinho', () => {
  const man = hire(), w = man.walker;
  for (let t = 0; t < 0.6; t += DT) man.update(DT, { move: NONE, run: false, jump: true }, G);
  man.update(DT, { move: NONE, run: false, jump: false }, G);
  assert.ok(!w.grounded && w.leapt);
  let yaw = 0, speed = 0;
  while (!w.grounded) {
    yaw = w.yaw;
    speed = w.speed;
    man.update(DT, { move: [1, 0], run: false, jump: false }, G);
  }
  assert.ok(speed < 0.7, 'ganhou ' + speed.toFixed(2) + ' m/s voando');
  assert.ok(Math.abs(yaw) < 0.05, 'virou no ar');
});
test('toque no ar: um mortal inteiro, para a frente ou para trás, chega em pé', () => {
  for (const [stick, back] of [[NORTH, false], [SOUTH, true]]) {
    for (const [hold, wait] of [[0.05, 0.1], [0.3, 0.1], [0.3, 0.7], [0.7, 0.1], [0.7, 0.8], [0.7, 1.8]]) {
      const r = flip({ hold, wait, press: 0.08, stick });
      const e = r.end;
      assert.strictEqual(e.type, 'landed', `pulo ${hold} s, giro aos ${wait} s: ${JSON.stringify(r.seen)}`);
      assert.strictEqual(e.back, back);
      assert.strictEqual(e.turns, 1);
      assert.strictEqual(e.how, 'clean', `pulo ${hold} s, giro aos ${wait} s: ${e.how}`);
    }
  }
});
test('segurar encolhido: soltando na hora dá dois mortais, não soltando dá no chão', () => {
  const good = [];
  for (let press = 0.6; press < 3; press += 0.2) {
    const { end } = flip({ hold: 0.7, wait: 0.1, press, stick: SOUTH });
    if (end.type === 'landed' && end.turns === 2 && end.how === 'clean') good.push(press.toFixed(1));
  }
  console.log('  soltou em (s) para dois limpos: ' + good.join(' '));
  assert.ok(good.length >= 2, 'duplo impossível');
  assert.strictEqual(flip({ hold: 0.7, wait: 0.1, press: 9, stick: SOUTH }).end.type, 'fall');
});
test('mortal correndo: sai do pulo com a velocidade da corrida', () => {
  const { man, end } = flip({ hold: 0.5, wait: 0.15, press: 0.08, stick: NORTH, walk: true });
  assert.strictEqual(end.type, 'landed');
  assert.ok(man.walker.speed > 3, 'perdeu a corrida: ' + man.walker.speed);
});
test('quedas sorteadas: param, ninguém entra no chão, levanta de pé e nenhum osso dá tranco', () => {
  const rng = new LUA.math.Rng(5), terrain = load.terrain(LUA), hill = new LUA.Surface(terrain);
  hill.onRamp = () => false;
  let deepest = { deep: -1 }, rough = 0, longest = 0, rise = 0;
  for (let k = 0; k < 24; k++) {
    const surface = k % 2 ? hill : FLAT, man = hire(surface);
    if (k % 2) man.place(rng.range(-200, 200), rng.range(-200, 60), rng.range(-3, 3));
    for (let t = 0; t < 0.3; t += DT) man.update(DT, { move: NONE, run: false, jump: false }, G);
    man.fall({
      vel: [rng.range(-4, 4), rng.range(0, 2), rng.range(-4, 4)],
      spin: [rng.range(-3, 3), rng.range(-2, 2), rng.range(-3, 3)], why: 'tackle',
    });
    let before = null, down = 0, t = 0;
    for (; t < 20; t += DT) {
      const still = { move: NONE, run: false, jump: false };
      man.update(DT, man.lying ? { ...still, jump: true } : still, G);
      const { rig } = man.body, now = rig.world.map(m => m.slice());
      for (const m of now) assert.ok(m.every(Number.isFinite), 'NaN na queda ' + k);
      if (before) rough = Math.max(rough, jerk(before, now));
      before = now;
      if (Math.round(t / DT) % 4 === 0) {
        const s = sink(rig, surface);
        if (s.deep > deepest.deep) deepest = { ...s, k, t: t.toFixed(2), what: man.tumble ? 'caindo' : man.rise ? 'levantando' : 'de pé' };
      }
      if (man.tumble) down = t;
      if (man.events.splice(0).some(e => e.type === 'up')) break;
    }
    assert.ok(t < 20, `queda ${k} não levantou`);
    longest = Math.max(longest, down);
    rise = Math.max(rise, t - down);
    const up = Q.rotate(man.body.root.q, [0, 1, 0]);
    assert.ok(up[1] > 0.99, 'não ficou de pé');
  }
  console.log(`  no chão até ${longest.toFixed(1)} s, levanta em até ${rise.toFixed(1)} s, tranco ${rough.toFixed(0)}° por quadro`);
  console.log(`  ponto mais fundo: ${(deepest.deep * 100).toFixed(1)} cm (${deepest.bone}, ${deepest.what}, queda ${deepest.k}, t ${deepest.t})`);
  assert.ok(longest < 9);
  assert.ok(deepest.deep < 0.12); // o pó é fofo: o traje pode marcar o chão, não atravessar
  assert.ok(rough < 45);
});
test('pedra na canela derruba quem corre, parede devolve de costas, gente só esbarra', () => {
  const run = o => {
    const man = hire(FLAT, () => [o]);
    man.place(0, 12, 0);
    for (let t = 0; t < 12; t += DT) {
      man.update(DT, { move: NORTH, run: true, jump: false }, G);
      const e = man.events.splice(0).find(x => x.type === 'fall');
      if (e) return { man, e };
    }
    return { man };
  };
  const low = run({ x: 0, y: 0.1, z: -2, r: 0.6 });
  assert.strictEqual(low.e.why, 'trip');
  assert.ok(low.man.tumble.vel[2] < -1, 'devia passar por cima da pedra');
  const wall = run({ x: 0, y: 1.5, z: -4, r: 2 });
  assert.strictEqual(wall.e.why, 'trip');
  assert.ok(wall.man.tumble.vel[2] > 0, 'devia voltar da parede');
  assert.ok(!run({ x: 0, y: 0.9, z: -2, r: 0.35, soft: true }).e);
});
test('cair com a bandeira na mão larga a bandeira', () => {
  const man = hire();
  const flag = man.plant(0, 4, [0, 1, 0]);
  for (let t = 0; t < 0.5; t += DT) {
    flag.update(DT, G);
    man.update(DT, { move: NONE, run: false, jump: false }, G);
  }
  assert.ok(man.planting);
  man.fall({ vel: [2, 0.5, 0], spin: [0, 0, -2], why: 'tackle' });
  assert.ok(!man.planting && flag.fall, 'a bandeira continuou de pé');
});
