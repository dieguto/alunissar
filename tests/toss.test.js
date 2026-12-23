// PROTOTYPE - NOT FOR PRODUCTION
// O arremesso: a marca que se vê ao mirar é onde a bandeira cai, a parábola é a de Galileu, o mastro crava de pé, bate em
// pedra sem entrar nela, a mão segura de verdade até a hora de soltar, e o pano não estica.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, stage, duel, rob, SPOT } = require('./stage.js');
const V = LUA.v3, Q = LUA.quat, T = LUA.tune, DT = 1 / 60, G = T.gravity;
const STILL = { move: [0, 0], run: false, jump: false }, RUN = { move: [0, -1], run: true, jump: false };
const cm = v => (v * 100).toFixed(1) + ' cm';

/** Um voo sobre chão liso. */
const fly = (o = {}) => new LUA.Toss({
  from: [0, 1.8, 0], vel: LUA.Toss.push(0, T.throw_speed), yaw: 0, ground: () => 0, ...o,
});

/** Um astronauta parado, com uma bandeira nas costas. */
function scene() {
  const world = stage(), me = world.astronaut;
  world.showAstronaut = true;
  me.place(...SPOT, 0);
  const flag = new LUA.Flag({ pos: me.spot(), yaw: 0.4, design: 1, seed: 5, standing: true });
  world.flags.push(flag);
  me.receive(flag);
  const tick = (command = STILL) => {
    me.update(DT, command, G);
    world.waveFlags(DT, G);
    return me.events.splice(0);
  };
  const run = (seconds, command, each = () => { }) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) each(tick(command), t);
  };
  run(1);
  return { world, me, flag, tick, run };
}
/** Segura o botão por `hold` s, solta e espera a bandeira sair. @returns {LUA.Toss} o voo */
function hurl(s, { hold = 1, yaw = 0, command = STILL, each = () => { } } = {}) {
  assert.ok(s.me.aim());
  s.me.point(yaw);
  s.run(hold, command, each);
  s.me.hurl();
  for (let t = 0; t < 2 && !s.flag.flight; t += DT) each(s.tick(command), t);
  assert.ok(s.flag.flight, 'não saiu da mão');
  return s.flag.flight;
}
const middle = flag => V.add(flag.pos, Q.rotate(flag.q, [0, LUA.Toss.MIDDLE, 0]));

test('parado e com toda a força: uns 40 m de distância, 10 de altura e 7 s no ar, como manda a parábola', () => {
  const f = fly(), far = Math.hypot(f.to[0], f.to[2]), top = Math.max(...Array.from({ length: 200 }, (_, i) => f.at(i * f.time / 200).pos[1]));
  console.log(`  ${far.toFixed(1)} m, ${f.time.toFixed(2)} s, ${top.toFixed(1)} m de altura`);
  // da altura da mão até a ponta do mastro tocar o chão: h + v·t - g·t²/2 = altura do centro de massa na chegada
  const v = T.throw_speed / Math.SQRT2, end = -LUA.Toss.tip(Q.x(12 * Math.PI / 180))[1];
  const time = (v + Math.sqrt(v * v + 2 * G * (1.8 - end))) / G;
  assert.ok(Math.abs(f.time - time) < 1e-3, `${f.time} e não ${time}`);
  assert.ok(far > 37 && far < 43 && top > 9 && top < 12);
});
test('crava de pé: chega com o pé na frente, inclinado 12 graus, e o giro nunca muda de velocidade', () => {
  const f = fly(), up = q => Q.rotate(q, [0, 1, 0]), end = up(f.at(f.time).q);
  assert.ok(Math.abs(Math.acos(end[1]) - 12 * Math.PI / 180) < 1e-6 && end[2] > 0, 'o topo não ficou para trás');
  const rates = [], n = 50;
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1].map(k => up(f.at(k * f.time / n).q));
    rates.push(Math.acos(Math.min(1, V.dot(a, b))));
  }
  assert.ok(Math.max(...rates) - Math.min(...rates) < 1e-6, 'o giro acelerou no ar');
});
test('a corrida soma com o braço, e a encosta encurta ou alonga o voo', () => {
  const push = LUA.Toss.push(0, T.throw_speed), still = fly(), running = fly({ vel: V.add(push, [0, 0, -4]) });
  assert.ok(Math.abs(running.time - still.time) < 1e-6);
  assert.ok(Math.abs(-running.to[2] - (-still.to[2] + 4 * still.time)) < 1e-6);
  const up = fly({ ground: (x, z) => -z * 0.2 }), down = fly({ ground: (x, z) => z * 0.2 });
  assert.ok(up.time < still.time && still.time < down.time);
  assert.ok(Math.abs(up.to[1] + up.to[2] * 0.2) < 1e-6, 'não caiu no chão');
});
test('pedra no caminho: bate por fora, volta com pouca força e cai deitada para longe dela', () => {
  for (const [z, y, r] of [[-20, 10, 3], [-39.6, 0.4, 1], [-12, 8, 4]]) {
    const rock = { x: 0.2, y, z, r }, f = fly({ walls: () => [rock] });
    assert.ok(f.spent && !f.stuck, 'atravessou a pedra a ' + -z + ' m');
    for (let t = 0; t <= f.time; t += 0.02) {
      const { off } = LUA.Toss.gap([rock.x, rock.y, rock.z], f.at(t));
      assert.ok(off > r - 0.12, `entrou ${cm(r - off)} na pedra`);
    }
    assert.ok(f.time < 12 && f.to.every(Number.isFinite));
  }
  assert.ok(!fly({ walls: () => [{ x: 9, y: 0, z: -20, r: 3 }] }).spent, 'bateu em pedra que está ao lado');
});
test('a marca de quem mira é onde ela cai: parado, erro de menos de 5 cm; correndo reto, de menos de 1 m', () => {
  for (const [name, command, most] of [['parado', STILL, 0.05], ['correndo', RUN, 1]]) {
    const s = scene();
    s.run(command === RUN ? 3 : 0, command);
    s.me.aim();
    s.me.point(0.3);
    s.run(1, command);
    const mark = s.me.preview().to;
    s.me.hurl();
    for (let t = 0; t < 2 && !s.flag.flight; t += DT) s.tick(command);
    const { to } = s.flag.flight;
    for (let t = 0; t < 30 && !s.flag.standing; t += DT) s.tick(STILL);
    const off = Math.hypot(s.flag.foot[0] - mark[0], s.flag.foot[2] - mark[2]), far = Math.hypot(mark[0] - SPOT[0], mark[2] - SPOT[1]);
    console.log(`  ${name}: ${far.toFixed(1)} m, erro de ${cm(off)}`);
    assert.deepStrictEqual(s.flag.foot, to);
    assert.ok(s.flag.standing && off < most);
  }
});
test('quanto mais segura, mais longe vai; um toque só já joga alguns metros', () => {
  const far = [0, 0.4, 0.8, 2].map(hold => {
    const s = scene(), { to } = hurl(s, { hold });
    return Math.hypot(to[0] - SPOT[0], to[2] - SPOT[1]);
  });
  console.log('  ' + far.map(f => f.toFixed(1) + ' m').join(', '));
  assert.ok(far[0] > 3 && far[0] < 12 && far[1] > far[0] + 5 && far[2] > far[1] + 8 && Math.abs(far[3] - far[2]) < 1.5);
});
test('a mão segura o mastro até soltar, ele não pula de lugar e não passa por dentro do corpo', () => {
  const s = scene(), { me, flag } = s;
  let last = middle(flag), grip = 0, most = 0, near = Infinity, t = 0;
  const look = () => {
    const now = middle(flag);
    t += DT;
    most = Math.max(most, V.dist(now, last));
    last = now;
    if (!me.aiming) return;
    if (t > 0.5) grip = Math.max(grip, V.dist(me.body.palm(1), now));
    // o capacete e a mochila, como esferas
    for (const [bone, at, r] of [['head', [0, 1.7, 0], 0.19], ['chest', [0, 1.3, 0.24], 0.24]]) {
      near = Math.min(near, LUA.Toss.gap(me.body.rig.point(bone, at), flag).off - r);
    }
  };
  hurl(s, { hold: 1, each: look });
  console.log(`  mão a ${cm(grip)} do mastro, que anda no máximo ${cm(most)} por quadro e passa a ${cm(near)} do corpo`);
  assert.ok(grip < 0.07 && most < 0.16 && near > 0);
  assert.ok(!me.load && !me.aiming);
});
test('voando e cravando, o pano não estica nem entra no chão', () => {
  const s = scene(), { world, flag } = s;
  hurl(s, { command: RUN });
  let stretch = 0, deep = -Infinity;
  for (let t = 0; t < 14; t += DT) {
    s.tick(STILL);
    stretch = Math.max(stretch, flag.cloth.stretch);
    for (let k = 0; k < flag.cloth.n; k += 7) {
      const p = V.add(flag.pos, flag.cloth.at(k));
      deep = Math.max(deep, world.surface.height(p[0], p[2]) - p[1]);
    }
  }
  console.log(`  estica até ${(stretch * 100).toFixed(1)}%, passa a ${cm(-deep)} do chão`);
  assert.ok(flag.standing && stretch < 0.1 && deep < 0.02);
});
test('desistir devolve a bandeira às costas, e quem é derrubado mirando a larga ali mesmo', () => {
  const s = scene(), { me, flag } = s, home = V.sub(flag.pos, me.pos);
  me.aim();
  s.run(0.8);
  assert.ok(V.dist(V.sub(flag.pos, me.pos), home) > 0.3, 'o mastro nem saiu das costas');
  me.quit();
  s.run(1.2);
  assert.ok(me.load === flag && !me.aiming && V.dist(V.sub(flag.pos, me.pos), home) < 0.05);
  me.aim();
  s.run(0.5);
  me.fall({ why: 'trip', vel: [1, 0.3, 0] });
  s.run(3);
  assert.ok(!me.load && !me.aiming && !flag.flight && flag.fall && V.dist(flag.foot, me.pos) < 4);
});

// ---- na partida
/** `side` arremessa a bandeira que leva para o rumo `yaw`. @returns {LUA.Toss} o voo */
function lob(d, side, { yaw = 0, hold = 1 } = {}) {
  const flag = side.team.load.flag;
  assert.ok(side.body.aim(), 'não armou o braço');
  side.body.point(yaw);
  d.run(hold);
  side.body.hurl();
  d.run(2, () => !!flag.flight);
  assert.ok(flag.flight, 'não saiu da mão');
  return flag.flight;
}
/** Faz um serviço com as mãos e espera um acontecimento. @returns {number|null} s até ele */
function hands(d, side, act, piece, type) {
  const job = d.arena.errand(side, { act, piece }), from = d.seen.length;
  d.orders.set(side, () => job.over ? LUA.still : job.update(DT) || LUA.still);
  return d.run(6, () => d.seen.slice(from).some(e => e.type === type));
}

test('no ar e no chão ela não é de ninguém; cravada longe de uma base, sai com um puxão de meio segundo', () => {
  const d = duel({ gap: 6 }), flag = rob(d, d.a), { piece } = flag, { match } = d.arena, flight = lob(d, d.a);
  assert.ok(!piece.carrier && !piece.home && !d.a.team.load, 'ainda é de alguém');
  assert.ok(d.seen.some(e => e.type === 'toss' && e.team === d.a.team && e.piece === piece));
  assert.ok(d.arena.within(d.a, 50) !== piece, 'pegou com a mão uma que está no céu');
  assert.deepStrictEqual(d.arena.where(piece), flight.to);
  d.run(9, () => flag.standing);
  assert.ok(flag.standing && match.score(d.a.team) === 1);
  d.b.body.place(flight.to[0] + 1, flight.to[2], Math.PI / 2);
  const time = hands(d, d.b, 'lift', piece, 'take');
  console.log(`  na mão do outro em ${time.toFixed(2)} s`);
  assert.ok(time < T.free_time + 1.2 && d.b.team.load === piece && !d.seen.some(e => e.type === 'take' && e.air));
});
test('quem espera embaixo pega no ar; alguns metros antes, só pulando; e quem já leva uma leva o mastro no peito', () => {
  /** `ahead`: m antes da queda, no caminho dela. @returns {boolean} pegou? */
  const catches = (ahead, jump = false) => {
    const d = duel({ gap: 6 }), flag = rob(d, d.a), { to } = lob(d, d.a);
    d.b.body.place(to[0] + 0.2, to[2] + ahead, 0);
    d.orders.set(d.b, () => {
      const left = flag.flight ? flag.flight.time - flag.flight.t : 9;
      return { ...STILL, jump: jump && left < 1.7 && left > 1.05 }; // agacha e solta
    });
    d.run(9, () => !flag.flight);
    const got = d.b.team.load === flag.piece;
    assert.ok(got ? flag.held && d.seen.some(e => e.type === 'take' && e.air) : flag.standing, 'nem na mão nem no chão');
    return got;
  };
  assert.ok(catches(0), 'passou pela mão de quem esperava');
  assert.ok(!catches(2.5), 'pegou uma que passou por cima da cabeça');
  assert.ok(catches(2.5, true), 'o pulo não adiantou nada');

  const d = duel({ gap: 6 }), flag = rob(d, d.a), { to } = lob(d, d.a), { piece } = flag;
  d.b.team.load = { flag: null, owner: d.a.team }; // mãos cheias
  d.b.body.place(to[0], to[2], 0);
  d.run(14, () => !flag.flight);
  d.run(3);
  assert.ok(!piece.carrier && flag.fall && !flag.held, 'atravessou quem não podia pegar');
});
test('cair no próprio círculo não é ponto: ainda precisa fincar', () => {
  const d = duel({ gap: 40 }), flag = rob(d, d.a), { match } = d.arena, { base } = d.a.team;
  const far = -fly().to[2]; // m de um arremesso parado
  d.put(d.a, base[0] - far, base[1]);
  const { to } = lob(d, d.a, { yaw: -Math.PI / 2 });
  d.run(9, () => flag.standing);
  assert.ok(match.inside(to, d.a.team), 'errei o círculo: ' + to);
  assert.deepStrictEqual([match.score(d.a.team), flag.piece.home], [1, null]);
  d.put(d.a, to[0] + 1, to[2], Math.PI / 2);
  assert.ok(hands(d, d.a, 'lift', flag.piece, 'take') !== null);
  assert.ok(hands(d, d.a, 'plant', null, 'deliver') !== null);
  assert.strictEqual(match.score(d.a.team), 2);
});

/** Um adversário levando a bandeira para casa, a 60 m, com o dono dela correndo atrás. */
function hunted(toss, back = 4) {
  const d = duel({ level: { ...CONFIG.levels[1], toss, push: 0, daring: [0, 0], breath: 0 } }), { a, b } = d, flag = rob(d, a);
  for (const { brain } of [a, b]) {
    delete brain.update;
    Object.assign(brain, { phase: 'play', winded: false, rest: 0 });
  }
  d.put(a, ...SPOT, -Math.PI / 2);
  d.put(b, SPOT[0] - back, SPOT[1], -Math.PI / 2);
  return { ...d, flag };
}
test('perseguido, o adversário joga a bandeira para casa e corre atrás dela; no fácil quase nunca se lembra disso', () => {
  const d = hunted(1), { a, flag } = d, home = p => Math.hypot(p[0] - a.team.base[0], p[2] - a.team.base[1]);
  const time = d.run(6, () => !!flag.flight);
  assert.ok(time !== null, 'não jogou');
  const [from, to] = [home(a.body.pos), home(flag.flight.to)];
  d.run(0.5);
  console.log(`  jogou aos ${time.toFixed(1)} s, de ${from.toFixed(0)} m para ${to.toFixed(0)} m de casa`);
  assert.ok(to < from - 15, 'jogou para o lado errado');
  assert.ok(a.brain.plan.kind === 'fetch' && a.brain.plan.piece === flag.piece, 'largou a bandeira de mão: ' + a.brain.plan.kind);
  const again = d.run(25, () => !!flag.piece.carrier);
  console.log(`  pegou de novo ${again.toFixed(1)} s depois`);
  assert.ok(a.team.load === flag.piece, 'quem jogou estava na frente e perdeu a corrida');

  const never = hunted(0);
  never.run(6, () => never.seen.some(e => e.type === 'catch'));
  assert.ok(!never.seen.some(e => e.type === 'toss'));
  const [easy, normal, hard] = CONFIG.levels.map(l => l.toss);
  assert.ok(easy < 0.3 && easy < normal && normal < hard);
});
