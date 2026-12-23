// PROTOTYPE - NOT FOR PRODUCTION
// O jipe na partida: quem sobe, quem é atropelado, quem é tirado do banco e o que acontece quando ele tomba.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, duel, rob, found } = require('./stage.js');
const V = LUA.v3, T = LUA.tune, DT = 1 / 60, G = T.gravity;
const pedals = (gas = 0, steer = 0, brake = 0) => ({ ...LUA.still, wheel: { gas, steer, brake, hand: false } });

/** Uma disputa com o jipe no meio, `a` ao lado da porta da esquerda e `b` a 14 m dali, atrás dele. */
function yard(o = {}) {
  const d = duel({ jeep: true, ...o }), { garage } = d.arena, { jeep } = garage, { rover } = jeep;
  const beside = (side, out = 0, along = 0) => rover.point([side * (LUA.RoverBody.DOOR[0] + out), 0, LUA.RoverBody.DOOR[2] + along]);
  const put = (who, p, yaw = 0) => d.put(who, p[0], p[2], yaw);
  put(d.a, beside(-1));
  put(d.b, rover.point([0, 0, 14]));
  /** `a` vai até a porta e sobe. */
  const board = (who = d.a) => {
    const chore = garage.board(who);
    d.orders.set(who, () => (chore.over ? LUA.still : chore.update(DT) || LUA.still));
    const t = d.run(5, () => !!who.body.ride && who.body.ride.seated);
    assert.ok(t !== null, `não subiu: ${chore.why}`);
    d.orders.set(who, () => LUA.still);
    return t;
  };
  return { ...d, garage, jeep, rover, beside, place: put, board, drive: (...p) => d.orders.set(d.a, () => pedals(...p)) };
}

test('o jipe é de quem chegar primeiro, e volta a ser de ninguém quando ele desce', () => {
  const y = yard();
  y.place(y.b, y.beside(1));
  assert.equal(y.garage.offer(y.a), 'board');
  assert.equal(y.garage.offer(y.b), 'board');
  const time = y.board();
  assert.ok(time < 2, `levou ${time.toFixed(1)} s para subir`);
  assert.ok(y.jeep.driver === y.a.body && y.garage.driver === y.a);
  assert.equal(y.garage.offer(y.b), null, 'só tem um banco de motorista');
  assert.equal(y.garage.bar(), 'jeepTaken');
  assert.ok(y.seen.some(e => e.type === 'jeep' && e.team === y.a.team));
  assert.equal(y.garage.offer(y.a), 'leave');
  y.garage.leave(y.a);
  y.run(1.5);
  assert.ok(!y.a.body.ride && !y.jeep.driver && y.garage.free);
  const [x, ground, z] = y.beside(-1);
  assert.ok(Math.hypot(y.a.body.pos[0] - x, y.a.body.pos[2] - z) < 0.6, 'desceu fora da porta');
  assert.ok(Math.abs(y.a.body.pos[1] - y.world.terrain.height(y.a.body.pos[0], y.a.body.pos[2])) < 0.05 && ground < Infinity);
});

test('dois sobem ao mesmo tempo: só o primeiro senta, e o outro fica sabendo', () => {
  const y = yard();
  y.place(y.b, y.beside(1, 1.5));
  const [first, second] = [y.garage.board(y.a), y.garage.board(y.b)];
  for (const [who, chore] of [[y.a, first], [y.b, second]]) y.orders.set(who, () => (chore.over ? LUA.still : chore.update(DT) || LUA.still));
  y.run(3);
  assert.ok(y.a.body.ride && !y.b.body.ride);
  assert.equal(second.why, 'jeepTaken');
});

test('dirigindo, o corpo vai com o jipe, e a perna descansa', () => {
  const y = yard();
  y.board();
  const from = y.jeep.pos;
  y.drive(1);
  y.run(4);
  assert.ok(y.rover.pace > 6, `só ${y.rover.pace.toFixed(1)} m/s em 4 s`);
  assert.ok(V.dist(y.jeep.pos, from) > 12);
  assert.ok(V.dist(y.a.body.pos, y.a.body.ride.feet) < 1e-6 && V.dist(y.a.body.walker.vel, y.rover.vel) < 1e-6);
  assert.ok(y.a.body.effort < 0.05, 'quem dirige não cansa');
  y.drive(0, 0, 1);
  y.run(5);
  assert.ok(y.jeep.speed < 0.1, 'o freio não segurou');
});

test('descer com o jipe correndo joga a pessoa no chão, e devagar não', () => {
  for (const [time, falls] of [[0.5, false], [4, true]]) {
    const y = yard();
    y.board();
    y.drive(1);
    y.run(time);
    y.garage.leave(y.a);
    y.run(0.9);
    assert.ok(!y.a.body.ride, 'ainda está no banco');
    assert.equal(y.a.body.fallen, falls, `depois de ${time} s de motor`);
    y.run(8);
    assert.ok(y.jeep.speed < 0.1, 'sozinho ele freia');
  }
});

/** `a` sobe e dirige para cima de `b`, que está `far` m à frente. @returns {number[][]} a velocidade do jipe antes e depois */
function charge(y, far, until = 6) {
  y.board();
  y.place(y.b, y.rover.point([0, 0, -far]), Math.PI);
  y.drive(1);
  let before = null;
  y.run(until, () => {
    if (!y.b.body.fallen) before = [...y.rover.vel];
    return y.b.body.fallen;
  });
  return [before, y.rover.vel];
}

test('atropelar derruba, e os dois dividem o impulso', () => {
  const y = yard(), [before, after] = charge(y, 14), flat = ([x, , z]) => [x, 0, z];
  assert.ok(y.b.body.fallen, 'o jipe atravessou a pessoa');
  const m1 = T.jeep_mass + T.body_mass, m2 = T.body_mass, given = flat(y.b.body.tumble.vel), lost = flat(V.sub(before, after));
  const aside = V.len(V.reject(given, V.norm(flat(before))));
  console.log(`  o jipe vinha a ${V.len(before).toFixed(1)} e ficou com ${V.len(after).toFixed(1)} m/s; a pessoa saiu a `
    + `${V.len(given).toFixed(1)} m/s, ${aside.toFixed(1)} deles para o lado`);
  assert.ok(V.dist(V.mul(lost, m1), V.mul(given, m2)) < 0.12 * m1 * V.len(before), 'o impulso não fecha');
  assert.ok(aside > 1.5, 'saiu reto, e o jipe passa por cima');
  const push = y.pushes()[0];
  assert.ok(push && push.by === y.a.team && push.victim === y.b.team && push.fell);
});

test('atropelar quem leva bandeira deixa a bandeira no chão, e o jipe não carrega nada', () => {
  const y = yard(), flag = rob(y, y.b);
  charge(y, 14);
  y.run(1);
  assert.ok(!y.b.team.load && !y.a.team.load && flag.fall);
});

test('devagar ele só empurra', () => {
  const y = yard();
  y.board();
  y.place(y.b, y.rover.point([0, 0, -3]), Math.PI);
  y.orders.set(y.a, () => pedals(y.rover.pace < 1.6 ? 0.5 : 0));
  y.run(4);
  assert.ok(!y.pushes().length && !y.b.body.fallen);
  const edge = y.jeep.toward(y.b.body.pos);
  assert.ok(edge.far > 0.1, `a pessoa está ${edge.far.toFixed(2)} m para dentro do jipe`);
});

test('quem passa por cima, num pulo, não é atropelado', () => {
  const y = yard(), high = y.rover.point([0, 0, 0]);
  assert.ok(y.jeep.toward([high[0], high[1] + 0.9, high[2]]));
  assert.equal(y.jeep.toward([high[0], high[1] + 1.3, high[2]]), null);
});

test('encostar no jipe é encostar em quem dirige: com bandeira ele a perde, sem bandeira nada acontece', () => {
  for (const carrying of [true, false]) {
    const y = yard();
    if (carrying) rob(y, y.a); else found(y);
    y.place(y.a, y.beside(-1));
    y.board();
    y.place(y.b, y.rover.point([0.3, 0, 1.56 + 0.4])); // atrás, longe do banco
    y.run(0.3);
    assert.equal(y.a.body.fallen, carrying);
    assert.equal(!!y.b.team.load, carrying, 'a bandeira devia ter mudado de costas');
    assert.equal(!!y.jeep.driver, !carrying);
  }
});

test('embalado, quem leva bandeira atropela o dono dela em vez de ser pego por ele', () => {
  const y = yard();
  rob(y, y.a);
  y.board();
  y.place(y.b, y.rover.point([0, 0, -14]), Math.PI);
  y.drive(1);
  y.run(6, () => y.b.body.fallen || !y.a.body.ride);
  assert.ok(y.b.body.fallen, 'o dono ficou de pé');
  assert.ok(y.a.body.ride && y.a.team.load, 'foi tirado do banco por quem estava atropelando');
});

test('correr para cima do lado do jipe não é ser atropelado: o jipe é que tem de vir', () => {
  const y = yard();
  rob(y, y.a);
  y.board();
  y.place(y.b, y.rover.point([9, 0, -3]));
  y.orders.set(y.a, () => pedals(y.jeep.speed < 2.2 ? 1 : 0));
  y.orders.set(y.b, () => { // mira onde o jipe vai estar
    const { pos, walker: { speed } } = y.b.body, { vel } = y.rover, at = [y.jeep.pos[0], y.jeep.pos[2]];
    const t = Math.min(LUA.leadTime([pos[0], pos[2]], Math.max(speed, 3), at, [vel[0], vel[2]]), 3);
    const d = [at[0] + vel[0] * t - pos[0], at[1] + vel[2] * t - pos[2]], far = Math.hypot(...d);
    return { move: d.map(v => v / far), run: true, jump: false };
  });
  y.run(8, () => y.b.body.fallen || !y.a.body.ride);
  assert.ok(!y.a.body.ride && y.b.team.load, 'alcançou o jipe pelo lado e não pegou quem dirigia');
});

/** O jipe, já a `speed` m/s, chega em `b`, que está a `off` m do meio do caminho dele. Este lado da arena é livre. */
function clip(off, speed, ready = () => { }) {
  const y = yard(), [x, z] = y.arena.center;
  y.board();
  y.rover.place(x, z, -Math.PI / 2);
  y.place(y.b, y.rover.point([off, 0, -8]), Math.PI / 2);
  ready(y);
  y.drive(1);
  const met = y.run(6, () => {
    y.rover.vel = [speed, y.rover.vel[1], 0];
    return y.jeep.local(y.b.body.pos)[2] > -2.1;
  });
  assert.ok(met !== null, 'o jipe não chegou nele');
  return y;
}

/** Por quantos segundos seguidos o jipe leva `b` com ele, olhando o que o corpo anda, e não a velocidade que ele diz ter. */
function carried(y, seconds) {
  let last = null, now = 0, most = 0;
  y.run(seconds, () => {
    const { tumble, pos } = y.b.body, at = tumble ? [...tumble.com] : [...pos], [x, , z] = y.jeep.local(at);
    const apart = last ? V.dist(V.mul(V.sub(at, last), 1 / DT), y.rover.vel) : Infinity;
    last = at;
    now = Math.abs(x) < 1.5 && Math.abs(z) < 2.6 && apart < 1.5 ? now + DT : 0;
    most = Math.max(most, now);
  });
  return most;
}

test('quem é atropelado sai da frente: o jipe não leva ninguém no capô', () => {
  for (const speed of [4, 7, 10]) for (const off of [-0.8, -0.5, 0, 0.2, 0.5]) {
    const time = carried(clip(off, speed), 4);
    assert.ok(time < 0.7, `a ${speed} m/s e ${off} m do meio, foi de carona por ${time.toFixed(1)} s`);
  }
});

test('pegar alguém com a quina freia o jipe, mas não o faz rodar', () => {
  for (const off of [-1, -0.6, 0.8]) {
    const y = clip(off, 8), { yaw } = y.rover;
    y.run(2);
    const turned = Math.abs(LUA.math.angle(yaw, y.rover.yaw)) / LUA.math.DEG;
    assert.ok(y.b.body.fallen && turned < 20 && y.jeep.speed > 6, `rodou ${turned.toFixed(0)}° e ficou a ${y.jeep.speed.toFixed(1)} m/s`);
  }
});

test('quem já está caído no caminho também sai de lado, e isso não conta como outro atropelamento', () => {
  for (const off of [0, 0.4]) for (const speed of [4, 8]) {
    const y = clip(off, speed, ({ b, run }) => {
      b.body.fall({ vel: [0, 0, 0], spin: [2, 0, 0], why: 'push' });
      run(2);
    });
    const time = carried(y, 3);
    assert.ok(time < 0.7, `a ${speed} m/s, foi levado por ${time.toFixed(1)} s`);
    assert.equal(y.pushes().length, 0);
  }
});

test('a folga de quem acabou de se levantar vale contra gente, não contra o jipe', () => {
  const y = clip(0.2, 7, ({ b }) => { b.team.safe = 9; });
  y.run(0.3);
  assert.ok(y.b.body.fallen, 'o jipe não o derrubou');
  assert.ok(carried(y, 3) < 0.7, 'foi levado de pé no bico');
});

test('o jipe vazio, ainda andando, também tira do caminho quem acabou de pular dele', () => {
  const y = clip(0, 6);
  y.garage.leave(y.a);
  y.run(0.6);
  y.rover.vel = [6, 0, 0];
  y.a.body.tumble = null;
  y.place(y.a, y.rover.point([0.1, 0, -3]), 0);
  y.run(1);
  assert.ok(y.a.body.fallen && !y.jeep.driver, 'o jipe o levou no bico');
  assert.ok(!y.pushes().some(e => e.victim === e.by), 'contou como se ele tivesse atropelado a si mesmo');
});

test('devagar, o jipe empurra quem está caído, e o corpo tem a velocidade com que anda', () => {
  const y = clip(0.3, 2, ({ b, run }) => {
    b.body.fall({ vel: [0, 0, 0], spin: [2, 0, 0], why: 'push' });
    run(2);
  });
  let from = null, said = 0, frames = 0;
  y.run(1.5, t => {
    y.rover.vel = [2, y.rover.vel[1], 0];
    const { tumble } = y.b.body;
    if (t < 0.5 || !tumble) return;
    from = from || [...tumble.com];
    said += tumble.vel[0] * DT;
    frames++;
  });
  const gone = y.b.body.tumble.com[0] - from[0];
  assert.ok(frames > 50 && gone > 0.5, `o jipe passou por dentro dele: só andou ${gone.toFixed(2)} m`);
  assert.ok(Math.abs(said - gone) < 0.35 * gone, `andou ${gone.toFixed(2)} m, e a velocidade dele somava ${said.toFixed(2)} m`);
});

test('do banco não se pega ninguém', () => {
  const y = yard();
  rob(y, y.b);
  y.board();
  y.place(y.b, y.rover.point([0.3, 0, 1.56 + 0.4]));
  y.run(0.5);
  assert.ok(y.b.team.load && !y.b.body.fallen && !y.a.team.load);
});

test('um empurrão tira do banco, e quem cai não atravessa o jipe', () => {
  const y = yard();
  y.board();
  y.place(y.b, y.beside(-1, -0.35), -Math.PI / 2 + y.rover.yaw);
  y.b.body.push(y.a.body);
  // os dois encostos e o painel são o que há de mais alto no caminho de quem voa
  const tall = [[-0.42, 0.75, 0.55, 0.14], [0.42, 0.75, 0.55, 0.14], [0, 0.94, -0.6, 0.14]];
  let inside = 0, age = 0;
  y.run(3, () => {
    const { tumble } = y.a.body;
    if (!tumble || (age += DT) < 0.25) return; // o instante em que ele ainda está saindo do banco
    const deep = LUA.Tumble.BALLS.some(b => {
      const p = y.jeep.local(V.add(tumble.com, tumble.dir(b.arm)));
      return tall.some(([x, h, z, r]) => V.dist(p, [x, h, z]) < r + b.r - 0.05);
    });
    if (deep) inside += DT;
  });
  assert.ok(y.pushes().some(e => e.victim === y.a.team && e.fell) && !y.jeep.driver, 'continuou sentado');
  const lying = y.jeep.toward(y.a.body.pos);
  assert.ok(!lying || lying.far > 0.2, 'parou embaixo do jipe');
  assert.ok(inside < 0.05, `passou ${inside.toFixed(2)} s por dentro do banco ou do painel`);
});

test('bater numa pedra joga quem dirige por cima do painel, com a velocidade que o jipe tinha', () => {
  const y = yard();
  y.board();
  const at = y.rover.point([0, 0, -20]), rock = { x: at[0], y: y.world.terrain.height(at[0], at[2]) + 0.9, z: at[2], r: 1.4 };
  const { fixed } = y.world;
  y.world.fixed = (x, z, r) => [...fixed.call(y.world, x, z, r), ...(Math.hypot(x - rock.x, z - rock.z) < r + rock.r ? [rock] : [])];
  const ahead = y.rover.ahead;
  y.drive(1);
  let pace = 0, seen = null;
  y.run(8, () => {
    if (!y.jeep.driver) seen = seen || { vel: y.a.body.tumble.vel.slice(), why: y.a.body.tumble };
    else pace = y.rover.pace;
    return !!seen;
  });
  assert.ok(seen, 'continuou sentado');
  const speed = V.dot(seen.vel, ahead);
  console.log(`  bateu a ${pace.toFixed(1)} m/s e voou a ${speed.toFixed(1)} m/s`);
  assert.ok(speed > pace * 0.7 && speed < pace * 1.2);
});

test('tombado, ninguém fica no banco; outra pessoa desvira, ou ele se desvira sozinho', () => {
  const LUAQ = LUA.quat;
  for (const help of [true, false]) {
    const y = yard();
    y.board();
    y.rover.q = LUAQ.mul(y.rover.q, LUAQ.z(Math.PI * 0.55));
    y.rover.com = V.add(y.rover.com, [0, 0.8, 0]);
    y.run(0.1);
    assert.ok(!y.jeep.driver && y.a.body.fallen, 'ficou no banco');
    y.run(1.5);
    assert.ok(y.rover.tipped);
    assert.equal(y.garage.bar(), 'jeepOver');
    if (help) {
      y.place(y.b, y.beside(y.garage.nearest(y.b.body), 0.4));
      assert.equal(y.garage.offer(y.b), 'right');
      y.garage.right(y.b);
    } else {
      y.place(y.a, y.rover.point([0, 0, 20]));
    }
    const t = y.run(12, () => y.garage.free);
    assert.ok(t !== null && (help ? t < 2 : t > T.jeep_wait - 2), `${help ? 'ajudado' : 'sozinho'}: ${t}`);
    y.run(1);
    assert.ok(y.rover.up[1] > 0.9 && y.rover.down === 4);
  }
});

test('uma bandeira caída não fica escondida embaixo do jipe', () => {
  const y = yard(), flag = rob(y, y.b), under = y.rover.point([0.2, 0, 0]);
  y.b.team.load = null;
  y.b.body.load = null;
  flag.piece.carrier = null;
  flag.drop([under[0], y.world.terrain.height(under[0], under[2]), under[2]], [1, 0, 0]);
  y.run(3);
  const [low, high] = [0.45, 1.7].map(s => y.jeep.toward(V.add(flag.foot, LUA.quat.rotate(flag.q, [0, s, 0]))));
  assert.ok(Math.max(low.far, high.far) > 0.3, 'ainda está embaixo');
});

test('uma nave descendo em cima do jipe: ele já saiu dali', () => {
  const y = yard(), { lander: l } = y.a.ship, from = y.jeep.pos;
  y.a.ship.update = () => { };
  Object.assign(l, { landed: false, crashed: false });
  l.pos = V.add(from, [2, 24, 0]);
  Object.defineProperty(l, 'altitude', { value: 24, configurable: true });
  y.run(0.2);
  assert.ok(V.dist(y.jeep.pos, from) > 6, 'ficou embaixo do jato');
});

test('com o jipe no meio, quem corre desvia dele', () => {
  const y = yard(), p = y.rover.point([0, 0, 4]), list = y.arena.blocks(p, 8, []);
  assert.ok(list.filter(b => y.jeep.toward([b.x, p[1], b.z]).far === 0).length === 2);
  const door = y.beside(-1);
  assert.ok(list.every(b => Math.hypot(b.x - door[0], b.z - door[2]) > b.r + 0.3), 'a porta ficou tapada');
});

test('o mastro de uma bandeira de pé barra o jipe, e ele não a derruba', () => {
  const y = yard();
  y.board();
  const at = y.rover.point([0, 0, -9]), pos = [at[0], y.world.terrain.height(at[0], at[2]), at[2]];
  const flag = new LUA.Flag({ pos, yaw: 0, design: 0, seed: 9, standing: true });
  y.world.flags.push(flag);
  y.orders.set(y.a, () => pedals(y.rover.pace < 2.5 ? 0.6 : 0));
  y.run(6);
  assert.ok(flag.standing && y.jeep.toward(pos).far > 0, 'passou por cima do mastro');
});

test('partida sem jipe: ele não aparece, não barra e não oferece nada', () => {
  const d = duel(), { garage } = d.arena;
  assert.ok(!garage.jeep.out && garage.offer(d.a) === null && !garage.blocks([0, 0, -45], 50).length);
  assert.ok(!d.world.objects().includes(garage.jeep.object));
  assert.equal(G, T.gravity);
});
