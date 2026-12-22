// PROTOTYPE - NOT FOR PRODUCTION
'use strict';
const test = require('node:test'), assert = require('node:assert'), load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/actors/flag-designs.js', 'js/actors/lander-model.js', 'js/actors/lander.js'
);
const T = LUA.tune;
const G = 1.62;
const plain = { height: () => 0, normal: () => [0, 1, 0] };
const moon = load.terrain(LUA);
const fly = (ship, seconds, input, stop = () => false) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    ship.update(1 / 60, typeof input === 'function' ? input(t, ship) : input, G);
    if (stop(ship)) return t;
  }
  return seconds;
};
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} devia ser ${b} ± ${e}`);

test('queda livre bate com a conta de papel', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 1000, 0] });
  fly(s, 10, { assist: false });
  near(s.vel[1], -16.2, 0.1, 'velocidade');
  near(1000 - s.pos[1], 81, 0.8, 'queda');
  near(s.fuel, T.lander_fuel, 1e-9, 'combustível');
});
test('foguete: a velocidade ganha segue Tsiolkovsky', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 5000, 0] }), m0 = s.mass;
  s.throttle = 1;
  fly(s, 20, { assist: false, up: true });
  near(s.vel[1] + G * 20, T.exhaust_speed * Math.log(m0 / s.mass), 0.5, 'delta-v');
});
test('assistida, sem tocar em nada, segura a velocidade vertical e freia de lado', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 800, 0], vel: [9, -5, -4] });
  fly(s, 30, { assist: true });
  near(s.vel[1], -5, 0.25, 'vertical');
  assert.ok(Math.hypot(s.vel[0], s.vel[2]) < 0.4, 'ainda desliza a ' + Math.hypot(s.vel[0], s.vel[2]).toFixed(2));
  assert.ok(s.tilt < 0.05);
});
test('combustível dá para mais de dois minutos pairando', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 300, 0] });
  const t = fly(s, 400, { assist: true }, q => q.fuel <= 0);
  assert.ok(t > 125 && t < 220, t.toFixed(0) + ' s');
});
test('pouso manso fica de pé, com a luz de contato antes do toque', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 12, 0], vel: [0, -1, 0] });
  const t = fly(s, 40, { assist: true }, q => q.landed);
  assert.ok(s.landed, 'não assentou em ' + t);
  assert.strictEqual(s.crashed, null);
  assert.deepStrictEqual(s.events.map(e => e.type), ['contact', 'touch', 'landed']);
  assert.ok(s.touch.down < 1.2, 'toque a ' + s.touch.down);
  assert.ok(s.tilt < 0.02);
  near(s.pos[1], 3.25, 0.12, 'altura parada');
  for (const l of s.legs) assert.ok(l > 0.02 && l < 0.12, 'compressão ' + l);
});
test('bater forte, escorregar de lado ou chegar deitada quebra', () => {
  const drop = (v, q) => {
    const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 4.2, 0], vel: v });
    if (q) s.q = q;
    fly(s, 6, { assist: false }, x => x.crashed || x.landed);
    return s;
  };
  assert.strictEqual(drop([0, -5, 0]).crashed, 'forte');
  assert.strictEqual(drop([4, -1, 0]).crashed, 'lado');
  assert.ok(drop([0, -2.8, 0], LUA.quat.z(0.95)).crashed);
  assert.strictEqual(drop([0.5, -2, 0.3]).crashed, null);
});
test('pouso bruto mas inteiro não quica nem vira', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 3.6, 0], vel: [0.9, -2.9, 0] });
  let top = 0, touched = false;
  fly(s, 12, { assist: false }, q => {
    touched = touched || !!q.touch;
    if (touched && q.vel[1] > 0) top = Math.max(top, q.altitude);
    return q.landed;
  });
  assert.ok(s.landed);
  assert.ok(top < 0.35, 'quicou ' + top.toFixed(2) + ' m');
});
test('nave pousada não anda nem gasta, e decola quando pedem', () => {
  const s = new LUA.Lander({ terrain: moon }).settle(0, 0, 0.4), p = s.pos.slice();
  fly(s, 5, { assist: true });
  assert.deepStrictEqual(s.pos, p);
  assert.ok(s.landed);
  assert.ok(s.tilt < 0.12, 'inclinada ' + s.tilt);
  s.launch();
  fly(s, 6, { assist: true, up: true });
  assert.ok(s.altitude > 12, s.altitude);
});
test('o piloto automático pousa inteiro na zona de pouso e nos arredores', () => {
  const a = 0.05, start = T.start_distance;
  for (const [target, from] of [[[0, 0], [0, start]], [[-120, 60], [0, start]], [[60, -60], [-200, 100]]]) {
    const s = new LUA.Lander({ terrain: moon }).place({
      pos: [from[0], moon.height(from[0], from[1]) + T.start_height, from[1]],
      vel: [0, -4, -10],
      yaw: a,
    });
    const t = fly(s, 260, () => LUA.autopilot(s, target, moon.size), q => q.landed || q.crashed);
    assert.strictEqual(s.crashed, null);
    assert.ok(s.landed);
    const off = Math.hypot(s.pos[0] - target[0], s.pos[2] - target[1]), left = s.fuel / T.lander_fuel * 100;
    console.log(`  ${target}: ${t.toFixed(0)} s, toque a ${s.touch.down.toFixed(2)} m/s,`
      + ` a ${off.toFixed(1)} m do alvo, sobram ${left.toFixed(0)}%`);
    assert.ok(off < 4);
  }
});
test('sem combustível o motor morre e avisa uma vez', () => {
  const s = new LUA.Lander({ terrain: plain }).place({ pos: [0, 900, 0], fuel: 5 });
  fly(s, 8, { assist: true, up: true });
  assert.strictEqual(s.throttle, 0);
  assert.strictEqual(s.events.filter(e => e.type === 'dry').length, 1);
});
test('calombo embaixo da barriga: as pernas ficam no ar e mesmo assim o pouso termina', () => {
  const at = [6.47, -165.3]; // aqui o chão entre as pernas é um palmo mais alto que em volta
  const s = new LUA.Lander({ terrain: moon }).place({ pos: [at[0], moon.height(...at) + 60, at[1] - 40], vel: [0, -4, 0] });
  const t = fly(s, 60, () => LUA.autopilot(s, at, moon.size), q => q.landed || q.crashed);
  assert.strictEqual(s.crashed, null);
  assert.ok(s.landed, `em ${t.toFixed(0)} s ainda escorrega a ${Math.hypot(...s.vel).toFixed(2)} m/s`);
  assert.ok(t < 35 && s.tilt < 0.2, `${t} s, inclinada ${s.tilt}`);
});
