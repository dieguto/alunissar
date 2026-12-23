// PROTOTYPE - NOT FOR PRODUCTION
// O empurrão: os dois corpos levam o mesmo impulso, quem vê o tranco vir recua e fica de pé, quem está de costas,
// correndo ou no ar cai, e a bandeira de quem cai fica no chão. As mãos chegam ao peito do outro sem entrar nele.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, duel, found, rob, SPOT } = require('./stage.js');
const V = LUA.v3, T = LUA.tune, DT = 1 / 60, G = T.gravity, STILL = LUA.still;
const NORTH = { move: [0, -1], run: true, jump: false };

const speed = b => Math.hypot(b.walker.vel[0], b.walker.vel[2]);

test('terceira lei: o que um ganha o outro perde, com qualquer massa e qualquer velocidade', () => {
  const body = (z, vz, mass) => ({ pos: [0, 0, z], ahead: [0, 0, -1], walker: { vel: [0, 0, vz], spec: { mass, height: 1.8 } } });
  for (const [va, vb, ma, mb] of [[0, 0, 160, 160], [-4.4, 0, 160, 160], [-4.4, 4.4, 160, 160], [-2, 1, 160, 62], [1, -1, 160, 160]]) {
    const { kick, back } = LUA.push.trade(body(0, va, ma), body(-1, vb, mb));
    assert.ok(Math.abs(kick[2] * mb + back[2] * ma) < 1e-9, 'momento sumiu');
    assert.ok(kick[2] < 0 && back[2] > 0);
  }
  const { kick } = LUA.push.trade(body(0, 0, 160), body(-1, 0, 160));
  console.log(`  parados: ${(-kick[2]).toFixed(2)} m/s para cada um, ponto de captura a ${LUA.push.stride(-kick[2]).toFixed(2)} m`);
});
test('parado e de frente: ele recua uns passos e fica de pé, e você também anda para trás', () => {
  const d = duel(), [from, mine] = [d.b.body.pos.slice(), d.a.body.pos.slice()];
  assert.ok(d.a.body.push(d.b.body));
  const hit = d.run(1, () => d.pushes().length > 0);
  assert.ok(hit !== null && hit < 0.3, 'não acertou');
  d.run(3);
  const off = from[2] - d.b.body.pos[2], back = d.a.body.pos[2] - mine[2];
  console.log(`  acertou em ${hit.toFixed(2)} s; ele recuou ${off.toFixed(2)} m e quem empurrou ${back.toFixed(2)} m`);
  assert.deepStrictEqual([d.pushes()[0].fell, d.b.body.fallen, d.b.body.busy], [false, false, false]);
  assert.ok(off > 0.3 && off < 1.2, 'recuo: ' + off);
  assert.ok(back > 0.05 && back < 0.8, 'volta: ' + back);
});
test('de costas, de lado ou correndo, ele cai; a bandeira fica no chão, e não com quem empurrou', () => {
  for (const [name, face] of [['de costas', 0], ['de lado', Math.PI / 2]]) {
    const d = duel({ face }), flag = rob(d, d.b);
    d.a.body.push(d.b.body);
    d.run(1.5);
    assert.ok(d.pushes().length === 1 && d.pushes()[0].fell && d.b.body.fallen, name + ': não caiu');
    assert.ok(flag.fall && !flag.held && !d.a.body.load && !d.b.body.load, name + ': bandeira na mão de alguém');
    assert.deepStrictEqual([flag.piece.carrier, flag.piece.home, d.b.team.load], [null, null, null]);
    assert.ok(!d.seen.some(e => e.type === 'drop'), 'a queda virou duas notícias');
  }
  const d = duel({ gap: 9 });
  d.orders.set(d.b, () => ({ move: [0, 1], run: true, jump: false })); // vem correndo para cima
  d.run(4, () => {
    if (LUA.push.between(d.a.body, d.b.body).far < 2) d.a.body.push(d.b.body);
    return d.pushes().length > 0;
  });
  assert.ok(d.pushes().length && d.pushes()[0].fell, 'quem vinha correndo não caiu');
});
test('quem empurra correndo derruba até quem está de frente, e perde a corrida', () => {
  const d = duel({ gap: 12 });
  d.orders.set(d.a, () => NORTH);
  let before = 0;
  const t = d.run(6, () => {
    if (!d.pushes().length) before = speed(d.a.body);
    if (LUA.push.between(d.a.body, d.b.body).far < 2) d.a.body.push(d.b.body);
    return d.pushes().length > 0;
  });
  assert.ok(t !== null && d.pushes()[0].fell && d.b.body.fallen);
  console.log(`  chegou a ${before.toFixed(1)} m/s, saiu do tranco a ${speed(d.a.body).toFixed(1)} m/s`);
  assert.ok(before > 3.8 && speed(d.a.body) < before * 0.5);
});
test('no meio do pulo não há chão para se segurar: cai, e o giro é o do tranco', () => {
  const d = duel({ gap: 1.1 });
  let t = 0;
  d.orders.set(d.b, () => ({ ...STILL, jump: (t += DT) < 0.15 }));
  d.run(2, () => {
    const w = d.b.body.walker;
    if (w.leapt && w.vel[1] < 0.9) d.a.body.push(d.b.body);
    return d.pushes().length > 0;
  });
  assert.ok(d.pushes().length && d.pushes()[0].fell);
  assert.ok(V.len(d.b.body.tumble.spin) > 0.4, 'sem giro');
});
test('fora do alcance, atrás dos braços ou por cima da cabeça, o empurrão não pega ninguém', () => {
  const miss = (name, setup, act = d => d.a.body.push()) => {
    const d = duel(setup);
    if (setup.lift) d.b.body.walker.pos[1] += setup.lift;
    act(d);
    d.run(setup.lift ? 0.4 : 1);
    assert.strictEqual(d.pushes().length, 0, name);
  };
  miss('longe', { gap: 2.2 });
  miss('por cima', { gap: 0.9, lift: 2.4 });
  miss('atrás', {}, d => {
    d.b.body.place(SPOT[0], SPOT[1] + 1, 0);
    d.a.body.push();
  });
});
test('um empurrão por segundo, e ninguém empurra caído, no mortal nem com as mãos na bandeira', () => {
  const d = duel({ gap: 6 }), me = d.a.body;
  assert.ok(me.push());
  assert.ok(!me.push(), 'dois de uma vez');
  let again = null;
  d.run(2, t => {
    if (again === null && me.push()) again = t;
  });
  assert.ok(Math.abs(again - T.push_rest) < 0.05, 'de novo em ' + again);
  d.run(1.2);
  me.fall({ why: 'drop' });
  assert.ok(!me.push());
  const e = duel({ gap: 6 });
  e.world.addFlag(e.a.body.plant(0, 3, [0, 1, 0]));
  assert.ok(!e.a.body.push());
});
test('quem acabou de se levantar tem folga: não é empurrado, e se empurrar perde a folga', () => {
  const d = duel();
  d.b.team.safe = 2;
  d.a.body.push(d.b.body);
  d.run(0.6);
  assert.strictEqual(d.pushes().length, 0);
  d.run(0.6);
  d.a.team.safe = 9;
  d.b.team.safe = 0;
  d.a.body.push(d.b.body);
  d.run(0.6);
  assert.deepStrictEqual([d.pushes().length, d.a.team.safe], [1, 0]);
});
test('cambaleando ninguém pega ninguém; de pé de novo, o contato volta a valer', () => {
  const d = duel();
  found(d);
  d.b.team.base = SPOT.slice(); // `a` está dentro do círculo de `b`: basta encostar
  d.a.body.push(d.b.body);
  d.run(0.8);
  assert.ok(d.pushes().length === 1 && d.b.team.reeling && !d.seen.some(e => e.type === 'catch'), 'pegou cambaleando');
  d.run(2);
  d.orders.set(d.b, () => ({ move: [0, 1], run: false, jump: false }));
  assert.ok(d.run(4, () => d.seen.some(e => e.type === 'catch')) !== null, 'deixou de pegar para sempre');
});
test('o Caramelo empurrado escorrega, fica no chão um pouco e levanta sozinho', () => {
  const d = duel({ gap: 30 }), dog = d.world.robot, at = SPOT[1] - 1;
  dog.state = 'free';
  dog.fold = 0;
  dog.walker.place(d.b.body.pos[0], d.b.body.pos[2] - 1, 0);
  d.b.body.walker.yaw = 0;
  const from = dog.pos.slice();
  d.b.body.push(dog);
  let down = 0;
  d.run(6, () => {
    dog.live(DT, { target: dog.pos }, G);
    if (dog.daze > 0) down += DT;
  });
  const slid = Math.hypot(dog.pos[0] - from[0], dog.pos[2] - from[2]);
  console.log(`  escorregou ${slid.toFixed(2)} m e ficou ${down.toFixed(1)} s no chão`);
  assert.ok(at < 0 && slid > 0.08 && Math.abs(down - T.robot_daze) < 0.1 && dog.fold === 0);
});
test('nem no próprio círculo o dono está a salvo de um empurrão: ele cai, mas as bandeiras dele ficam de pé', () => {
  const d = duel({ face: 0 }), { match } = d.arena;
  found(d);
  d.b.team.base = [d.b.body.pos[0], d.b.body.pos[2]];
  d.run(0.5);
  assert.ok(match.inside(d.b.body.pos, d.b.team) && !d.b.body.fallen, 'só encostar já derrubou o dono em casa');
  d.a.body.push(d.b.body);
  d.run(1);
  assert.ok(d.b.body.fallen && d.pushes()[0].fell && !d.pushes()[0].piece);
  assert.strictEqual(match.score(d.b.team), 1, 'a bandeira dele saiu do lugar');
});
test('os adversários empurram conforme o nível: com chance 1 quase sempre, com chance 0 nunca', () => {
  const tries = push => {
    let count = 0;
    for (const gap of [2, 2.6, 3.2, 3.8]) {
      const d = duel({ gap, level: { ...CONFIG.levels[1], push } }), { a, b } = d;
      found(d);
      b.team.base = [b.body.pos[0], b.body.pos[2]]; // ele está em casa, e quem chega é um intruso
      d.orders.set(a, () => ({ ...NORTH, run: false }));
      d.orders.set(b, () => {
        b.brain.scuffle();
        return STILL;
      });
      d.run(5, () => {
        if (b.body.gesture && b.body.gesture.type === 'push') count++;
        return b.body.gesture && b.body.gesture.type === 'push' || a.body.fallen || b.body.fallen;
      });
    }
    return count;
  };
  const [always, never] = [tries(1), tries(0)];
  console.log(`  empurrou ${always} de 4 vezes com chance 1, ${never} com chance 0`);
  assert.ok(always >= 3);
  assert.strictEqual(never, 0);
});
test('as palmas chegam ao peito de quem é empurrado, e nunca entram nele', () => {
  const d = duel({ gap: 1.12 });
  let close = Infinity, deep = Infinity;
  d.a.body.push(d.b.body);
  d.run(0.7, () => {
    const { body } = d.a, g = body.gesture;
    if (!g || g.type !== 'push' || g.t < 0.1 || g.t > 0.75) return;
    for (const i of [0, 1]) {
      const palm = body.body.palm(i), chest = d.b.body.body.rig.point('chest', [0, 1.3, 0]);
      const gap = Math.hypot(palm[0] - chest[0], palm[2] - chest[2]);
      deep = Math.min(deep, gap);
      if (d.pushes().length) close = Math.min(close, gap);
    }
  });
  console.log(`  palma a ${(close * 100).toFixed(0)} cm do meio do peito no tranco, no mínimo ${(deep * 100).toFixed(0)} cm`);
  assert.ok(close < 0.36, 'empurrou o vazio');
  assert.ok(deep > 0.17, 'mão dentro do traje');
});
