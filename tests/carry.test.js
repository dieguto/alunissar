// PROTOTYPE - NOT FOR PRODUCTION
// A bandeira que muda de mãos: arrancada, nas costas de quem corre, passada de um para o outro num tranco, caída e
// fincada de novo. O mastro nunca pula de lugar, o pano não estica nem entra no chão, e as mãos seguram de verdade.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, stage } = require('./stage.js');
const V = LUA.v3, T = LUA.tune, DT = 1 / 60, G = T.gravity, SUN = [0.6, 0.3, 0.74];
const STILL = { move: [0, 0], run: false, jump: false }, RUN = { move: [0, -1], run: true, jump: false };
const SPOT = [0, -30]; // um lugar plano

/** Um astronauta parado com uma bandeira firme no chão ao alcance das mãos. */
function scene() {
  const world = stage(), me = world.astronaut;
  world.showAstronaut = true;
  me.place(...SPOT, 0);
  const flag = new LUA.Flag({ pos: me.spot(), yaw: 0.4, design: 1, seed: 5, standing: true });
  world.flags.push(flag);
  /** Um quadro do jogo. Devolve o que aconteceu com o astronauta. */
  const tick = (command = STILL) => {
    me.update(DT, command, G);
    world.waveFlags(DT, G);
    return me.events.splice(0);
  };
  const run = (seconds, command, each = () => { }) => {
    for (let t = 0; t < seconds; t += DT) each(tick(typeof command === 'function' ? command(t) : command), t);
  };
  /** Anda até acontecer `type`. @returns {number} segundos */
  const until = (type, command, each = () => { }) => {
    for (let t = 0; t < 12; t += DT) {
      const events = tick(command);
      each();
      if (events.some(e => e.type === type)) return t;
    }
    return assert.fail('não aconteceu: ' + type);
  };
  run(1);
  return { world, me, flag, tick, run, until };
}
/** A mesma cena, com a bandeira já nas costas. */
function loaded() {
  const s = scene();
  s.me.uproot(s.flag);
  s.until('took');
  s.run(1);
  return s;
}
const ends = f => [V.add(f.pos, f.onPole(0)), V.add(f.pos, f.poleTop())];
/** Quanto o mastro anda de um quadro para o outro: chamar `look` a cada quadro. */
function tracker(flag) {
  let last = ends(flag);
  return {
    most: 0,
    look() {
      const now = ends(flag);
      this.most = Math.max(this.most, ...now.map((p, i) => V.dist(p, last[i])));
      last = now;
    },
  };
}
/** Quanto o ponto mais fundo do pano está abaixo do chão (m). */
function sunk(flag, ground) {
  let deep = -Infinity;
  for (let k = 0; k < flag.cloth.n; k++) {
    const p = V.add(flag.pos, flag.cloth.at(k));
    deep = Math.max(deep, ground.height(p[0], p[2]) - p[1]);
  }
  return deep;
}
const cm = v => (v * 100).toFixed(1) + ' cm';

test('arrancar: as mãos vão no mastro, e a bandeira passa para as costas sem pular de lugar', () => {
  const { me, flag, run, until } = scene(), track = tracker(flag);
  let grip = 0;
  me.uproot(flag);
  const time = until('took', STILL, () => {
    track.look();
    if (me.flag && flag.tug.t > 0.25) flag.grips().forEach((g, i) => { grip = Math.max(grip, V.dist(g, me.body.palm(i))); });
  });
  run(1.5, STILL, () => track.look());
  console.log(`  ${time.toFixed(2)} s, mãos a ${cm(grip)} do mastro, que anda no máximo ${cm(track.most)} por quadro`);
  assert.ok(Math.abs(time - T.steal_time) < 0.1);
  assert.ok(grip < 0.06);
  assert.ok(track.most < 0.12);
  assert.ok(me.load === flag && flag.held && !me.planting && !flag.standing);
});
test('desistir no meio: o mastro volta para o buraco e a bandeira continua firme', () => {
  const { me, flag, run } = scene(), [before] = ends(flag);
  me.uproot(flag);
  run(T.steal_time * 0.6);
  assert.ok(flag.rise > 0.1, 'não tinha começado a sair');
  me.quit();
  run(1);
  assert.ok(flag.standing && !me.planting && !me.load);
  assert.ok(V.dist(ends(flag)[0], before) < 1e-6);
});
test('correndo, virando e pulando com ela: o pano não estica, não entra no chão, e o mastro fica atrás', () => {
  const { world, me, flag, run } = loaded();
  let stretch = 0, deep = -Infinity, back = Infinity;
  run(12, t => ({ move: [Math.sin(t * 0.8), -Math.cos(t * 0.8)], run: true, jump: t % 4 < 0.5 }), () => {
    stretch = Math.max(stretch, flag.cloth.stretch);
    deep = Math.max(deep, sunk(flag, world.surface));
    back = Math.min(back, V.dot(V.sub(ends(flag)[0], me.pos), V.mul(me.ahead, -1)));
  });
  console.log(`  estica até ${(stretch * 100).toFixed(1)}%, passa a ${cm(-deep)} do chão, mastro ${cm(back)} atrás`);
  assert.ok(stretch < 0.1);
  assert.ok(deep < 0.02);
  assert.ok(back > 0.05);
});
test('levar pesa: a corrida cai para carry_pace da solta', () => {
  const pace = s => {
    let sum = 0, n = 0;
    s.run(9, RUN, (_, t) => {
      if (t < 5) return;
      sum += s.me.walker.speed;
      n++;
    });
    return sum / n;
  };
  const free = pace(scene()), heavy = pace(loaded());
  console.log(`  ${free.toFixed(2)} m/s solto, ${heavy.toFixed(2)} m/s levando`);
  assert.ok(Math.abs(heavy / free - T.carry_pace) < 0.05);
});
test('fincar de novo: ela já vem aberta, e fica de pé à frente de quem trouxe', () => {
  const { me, flag, run, until } = loaded(), track = tracker(flag);
  run(3, RUN);
  run(3);
  const at = me.spot();
  track.look();
  track.most = 0;
  me.replant(SUN);
  const time = until('planted', STILL, () => track.look());
  console.log(`  ${time.toFixed(2)} s, mastro anda no máximo ${cm(track.most)} por quadro`);
  assert.ok(time < LUA.Flag.PLANT_TIME, 'demora menos que a primeira vez');
  assert.ok(track.most < 0.15);
  assert.ok(flag.standing && flag.rise < 1e-6 && !me.load);
  assert.ok(V.dist(flag.foot, at) < 0.05);
});
test('num tranco ela passa das costas de um para as do outro, e quem levava vai ao chão', () => {
  const { world, me, flag, run } = loaded(), [crew] = world.invite([CONFIG.nations[2]]), foe = crew.astronaut;
  run(4, RUN);
  crew.out = true;
  foe.place(me.pos[0] + 0.7, me.pos[2] + 0.6, 0);
  const track = tracker(flag);
  foe.receive(me.handOver());
  me.tackled(foe);
  run(2, STILL, () => {
    foe.update(DT, STILL, G);
    track.look();
  });
  console.log(`  o mastro anda no máximo ${cm(track.most)} por quadro`);
  assert.ok(track.most < 0.25);
  assert.ok(me.fallen && !me.load && foe.load === flag && flag.held);
});
test('quem cai larga: ela deita no pó ali perto, e dá para pegar de volta agachando', () => {
  const { world, me, flag, run, until } = loaded();
  run(4, RUN);
  me.fall({ why: 'trip' });
  const events = [];
  run(4, STILL, e => events.push(...e));
  const deep = sunk(flag, world.surface);
  assert.ok(events.some(e => e.type === 'dropped' && e.flag === flag));
  assert.ok(ends(flag)[1][1] - world.surface.height(flag.foot[0], flag.foot[2]) < 0.4, 'não deitou');
  assert.ok(deep < 0.02, 'pano dentro do chão: ' + cm(deep));
  until('up', RUN);
  const mid = V.lerp(...ends(flag), 0.5);
  me.place(mid[0], mid[2] + 0.42, 0);
  me.lift(flag);
  until('took');
  assert.strictEqual(me.load, flag);
});
test('mortal com ela nas costas: nem no pulo mais curto a ponta do mastro entra no chão', () => {
  const { world, me, flag, run } = loaded();
  let deep = -Infinity, flips = 0;
  for (const wait of [0.1, 0.4, 0.7]) for (const way of [-1, 1]) {
    run(3.5, t => { // um toque para pular e outro, `wait` segundos depois de sair do chão, para girar
      const again = t > 0.1 + wait && t < 0.2 + wait;
      return { move: again ? [0, way] : [0, 0], run: false, jump: t < 0.05 || again };
    }, e => {
      if (e.some(x => x.type === 'flip')) flips++;
      const [, tip] = ends(flag);
      if (me.flip) deep = Math.max(deep, world.surface.height(tip[0], tip[2]) - tip[1]);
    });
  }
  console.log(`  ${flips} mortais, a ponta passa a ${cm(-deep)} do chão`);
  assert.strictEqual(flips, 6);
  assert.ok(deep < 0.02);
});
test('longe de quem joga o pano não gasta conta: aberta e quieta; perto ela balança, e a que cravou torta também', t => {
  const world = stage(), { step } = LUA.Cloth.prototype, spent = new Map(), { nx, ny } = LUA.Flag.GRID;
  t.after(() => LUA.Cloth.prototype.step = step);
  LUA.Cloth.prototype.step = function (...a) {
    spent.set(this, (spent.get(this) || 0) + 1);
    step.apply(this, a);
  };
  const plant = (far, o) => {
    const x = SPOT[0] + far, pos = [x, world.terrain.height(x, SPOT[1]), SPOT[1]];
    const flag = new LUA.Flag({ pos, yaw: 0.4, design: 1, seed: 6, ...o });
    world.flags.push(flag);
    return flag;
  };
  for (const design of [0, 1]) LUA.Flag.fold(design);
  spent.clear();
  const near = plant(10), far = plant(120), crooked = plant(130, { standing: true });
  crooked.lean = LUA.quat.euler(0.4, 0, 0);
  for (let s = 0; s < 4; s += DT) world.waveFlags(DT, G, [SPOT[0], near.ground, SPOT[1]]);
  assert.ok(spent.get(near.cloth) > 1000 && !near.asleep, 'a de perto parou');
  assert.ok(spent.get(crooked.cloth) > 1000, 'a torta congelou fora do prumo');
  assert.strictEqual(spent.size, 2, 'a de longe gastou conta');
  const corner = V.sub(far.cloth.at(nx * ny - 1), far.onRod(far.rod));
  assert.ok(far.asleep && corner[1] < -0.8 && Math.hypot(corner[0], corner[2]) < 0.3, 'não está aberta: ' + corner.map(v => v.toFixed(2)));
});
