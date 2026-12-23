// PROTOTYPE - NOT FOR PRODUCTION
// Quem dirige o jipe mantém a postura: em qualquer volante, freada e balanço as mãos ficam no manche e na alça, as botas no
// piso, e o traje não atravessa banco, painel, manche nem roda. O pulo para subir e para descer não dá tranco em osso nenhum.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const load = require('./load.js');
const LUA = load(
  'js/world/terrain.js', 'js/world/surface.js', 'js/actors/flag-designs.js', 'js/actors/walker.js', 'js/actors/foot.js',
  'js/actors/lander-model.js', 'js/actors/astronaut-model.js', 'js/actors/flip.js', 'js/actors/rigid.js', 'js/actors/tumble.js',
  'js/actors/rover.js', 'js/actors/rover-model.js', 'js/actors/ride.js', 'js/actors/astronaut-stunts.js'
);
const V = LUA.v3, Q = LUA.quat, T = LUA.tune, DT = 1 / 60, { DEG } = LUA.math, SIDES = [-1, 1];
const FLAT = { height: () => 0, normal: () => [0, 1, 0] };
const LEANS = [-0.1, 0, 0.24].flatMap(ahead => [-0.16, 0, 0.16].map(out => [ahead, out]));

// ---- pele do traje e as peças do jipe que ela não pode atravessar ---------------------------------------------------------
const SKIN = (() => {
  const { data, count } = LUA.AstronautBody.build(), f = new Float32Array(data), u = new Uint8Array(data), out = [];
  for (let i = 0; i < count; i += 5) {
    if (f[i * 11 + 1] > 1.7 && f[i * 11 + 2] > 0.25) continue; // a antena é um arame e dobra
    out.push({ p: [f[i * 11], f[i * 11 + 1], f[i * 11 + 2]], a: u[i * 44 + 40], b: u[i * 44 + 41], w: u[i * 44 + 42] / 255 });
  }
  return out;
})();
/** Os pontos da pele no espaço do jipe, com o osso de cada um. */
function skin(rig, rover) {
  const names = [...rig.names.keys()], back = Q.conj(rover.q);
  return SKIN.map(v => {
    const at = i => LUA.mat4.point(rig.world[i], V.sub(v.p, rig.at[i]));
    const p = v.w > 0 && v.a !== v.b ? V.lerp(at(v.a), at(v.b), v.w) : at(v.a);
    return { bone: names[v.w > 0.5 ? v.b : v.a], p: Q.rotate(back, V.sub(p, rover.p)) };
  });
}
/** Quanto um ponto está dentro de uma caixa girada, m; negativo fora dela. */
const box = (at, half, q = Q.id()) => p => {
  const d = Q.rotate(Q.conj(q), V.sub(p, at));
  return Math.min(...half.map((h, i) => h - Math.abs(d[i])));
};
/** Idem, de um cano de a até b. */
const pipe = (a, b, r) => p => {
  const d = V.sub(b, a), k = LUA.math.sat(V.dot(V.sub(p, a), d) / V.dot(d, d));
  return r - V.dist(p, V.mad(a, d, k));
};
/** Idem, da roda da frente com o para-lama, virada `turn` rad. */
const tyre = (side, turn) => p => {
  const { wheel, axle, half } = LUA.Rover.SHAPE, d = Q.rotate(Q.y(turn), V.sub(p, [side * half, wheel, -axle]));
  return Math.min((d[1] > 0 ? 0.48 : wheel) - Math.hypot(d[1], d[2]), 0.152 - Math.abs(d[0]));
};
const hand = bone => bone.startsWith('hand');
const parts = side => ({
  painel: { depth: box([0, 0.94, -0.585], [0.185, 0.13, 0.0375], Q.x(-18 * DEG)), most: 0.01 },
  'coluna do painel': { depth: pipe([0, 0.446, -0.65], [0, 0.86, -0.6], 0.021), most: 0.01 },
  'descanso de braço': { depth: box([0, 0.675, 0.16], [0.0425, 0.02, 0.18]), most: 0.012 },
  'caixa do manche': { depth: box([0, 0.68, -0.13], [0.05, 0.0275, 0.075]), most: 0.01 },
  assento: { depth: p => Math.abs(p[0] - side * 0.42) < 0.2 && p[2] > -0.1 && p[2] < 0.45 && p[1] > 0.45 ? 0.6 - p[1] : -1, most: 0.045 },
  encosto: {
    depth: p => Math.abs(p[0] - side * 0.42) < 0.175 && p[1] > 0.6 && p[1] < 0.885 ? p[2] - (0.5 + (p[1] - 0.6) * 0.186) : -1, most: 0.03,
  },
  alça: { depth: pipe([side * 0.76, 0.76, -0.24], [side * 0.76, 0.93, -0.24], 0.0125), most: 0.01, skip: hand },
  'perna da alça': { depth: pipe([side * 0.748, 0.62, -0.315], [side * 0.7, 0.446, -0.41], 0.0125), most: 0.01 },
  piso: { depth: p => p[1] > 0.2 ? 0.446 - p[1] : -1, most: 0.02 },
});

/** Um jipe parado com alguém no banco `side`. */
function seated(side) {
  const rover = new LUA.Rover({ ground: FLAT }).place(0, 0, 0), body = new LUA.RoverBody(), jeep = { rover, body };
  const door = rover.point([side * LUA.RoverBody.DOOR[0], 0, LUA.RoverBody.DOOR[2]]);
  const walker = new LUA.Walker({ terrain: FLAT, spec: LUA.astronautSpec() }).place(door[0], door[2], side * 90 * DEG);
  const man = new LUA.AstronautBody(FLAT.height), stand = extra => man.update(DT, { ...walker, yawRate: 0, action: null, look: { yaw: 0, pitch: 0 }, ...extra });
  body.update(DT, rover);
  for (let k = 0; k < 40; k++) stand({});
  const ride = new LUA.Ride(jeep, { side, from: man.root });
  return { rover, body, jeep, walker, man, ride, stand, step: () => { ride.update(DT, T.jeep_board); stand({ ride }); } };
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

test('dirigindo: mãos no manche e na alça, botas no piso, e nada do traje atravessa o jipe', () => {
  const worst = {};
  let slack = 0, foot = 0;
  for (const side of SIDES) {
    const s = seated(side), list = parts(side);
    while (!s.ride.seated) s.step();
    for (const steer of [-1, 0, 1]) for (const gas of [-1, 0, 1]) for (const lean of LEANS) {
      for (let k = 0; k < 30; k++) {
        s.body.update(DT, s.rover, { order: { gas, steer, brake: 0, hand: false } });
        s.ride.lean = lean;
        s.stand({ ride: s.ride });
      }
      const grips = s.body.grips(side), seat = LUA.RoverBody.seat(side), local = p => Q.rotate(Q.conj(s.rover.q), V.sub(p, s.rover.p));
      for (const i of [0, 1]) {
        slack = Math.max(slack, V.dist(local(s.man.palm(i)), grips[i]));
        foot = Math.max(foot, V.dist(local(s.man.rig.point('foot' + 'LR'[i], [0.118 * SIDES[i], 0.11, 0])), seat.ankles[i]));
      }
      for (const { p, bone } of skin(s.man.rig, s.rover)) for (const [name, part] of Object.entries(list)) {
        if (part.skip && part.skip(bone)) continue;
        const deep = part.depth(p);
        if (!worst[name] || deep > worst[name].deep) worst[name] = { deep, bone, side, steer, gas, lean, most: part.most };
      }
    }
  }
  for (const [name, w] of Object.entries(worst)) console.log(`  ${name}: ${(w.deep * 100).toFixed(1)} cm (${w.bone}, banco ${w.side}, volante ${w.steer}, gás ${w.gas}, tronco ${w.lean})`);
  console.log(`  palma a ${(slack * 100).toFixed(1)} cm do punho, tornozelo a ${(foot * 100).toFixed(1)} cm do lugar`);
  assert.ok(slack < 0.03, `mão a ${slack.toFixed(3)} m`);
  assert.ok(foot < 0.02, `pé a ${foot.toFixed(3)} m`);
  for (const [name, w] of Object.entries(worst)) assert.ok(w.deep < w.most, `${name}: ${w.bone} entrou ${(w.deep * 100).toFixed(1)} cm`);
});

test('a roda da frente, virada até o fim, não encosta nas botas', () => {
  const most = (T.jeep_steer + 32) * DEG;
  let worst = -1;
  for (const side of SIDES) {
    const s = seated(side);
    while (!s.ride.seated) s.step();
    const points = skin(s.man.rig, s.rover);
    for (let turn = -most; turn <= most; turn += most / 8) for (const { p } of points) worst = Math.max(worst, tyre(side, turn)(p));
  }
  assert.ok(worst < -0.01, `entrou ${(worst * 100).toFixed(1)} cm`);
});

test('subir e descer, dos dois lados e andando: nenhum osso dá tranco, e os pés chegam ao chão no lugar', () => {
  for (const side of SIDES) for (const speed of [0, 3]) {
    const s = seated(side), { rover, ride, man } = s;
    let last = man.rig.world.map(m => m.slice()), rough = 0, time = 0;
    const step = extra => {
      rover.com = V.mad(rover.com, rover.vel, DT);
      if (extra.ride) ride.update(DT, T.jeep_board);
      s.stand(extra);
      rough = Math.max(rough, jerk(man.rig.world, last));
      last = man.rig.world.map(m => m.slice());
    };
    for (; !ride.seated; time += DT) step({ ride });
    assert.ok(Math.abs(time - T.jeep_board) < 0.05);
    for (let k = 0; k < 30; k++) step({ ride });
    rover.vel = [0, 0, -speed];
    ride.vel = rover.vel; // já vinha nesta velocidade
    ride.leave(side);
    while (!ride.off) step({ ride });
    const at = ride.landing();
    s.walker.place(at[0], at[2], rover.yaw).vel = [...rover.vel];
    const sole = Math.max(...[0, 1].map(i => Math.abs(man.feet[i].at[1])));
    for (let k = 0; k < 30; k++) step({});
    assert.ok(sole < 0.02, 'a bota não chegou ao chão');
    assert.ok(Math.abs(Math.abs(at[0]) - LUA.RoverBody.DOOR[0]) < 0.02);
    assert.ok(rough < 26, `banco ${side}, ${speed} m/s: um osso girou ${rough.toFixed(0)}° num quadro`);
  }
});

test('o tronco joga: vai para a frente na freada, para fora na curva, e nunca passa do limite', () => {
  const s = seated(-1), { rover, ride } = s;
  while (!ride.seated) s.step();
  const pull = (acc, time = 0.8) => {
    for (let t = 0; t < time; t += DT) {
      rover.vel = V.mad(rover.vel, acc, DT);
      ride.update(DT, T.jeep_board);
    }
    return ride.lean.slice();
  };
  assert.ok(pull([0, 0, 2.5])[0] > 0.06, 'freando');
  assert.ok(pull([0, 0, -2.5])[0] < -0.06, 'arrancando');
  assert.ok(pull([2.5, 0, 0])[1] > 0.06, 'curva para a direita joga para a esquerda');
  const [ahead, side] = pull([-400, 0, 400], 0.3);
  assert.ok(ahead <= 0.24 && Math.abs(side) <= 0.16, 'uma batida não dobra ninguém');
});
