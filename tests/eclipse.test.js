// PROTOTYPE - NOT FOR PRODUCTION
// Eclipse: a geometria (uma vez só, pelo céu, com a luz saindo da área do Sol que aparece) e o que o escuro muda para os
// adversários: quem anda de farol apagado só é visto de perto.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { LUA, duel, found, rob, SPOT } = require('./stage.js');
const T = LUA.tune, V = LUA.v3, { DEG } = LUA.math, sky = LUA.skyDirections(T);
const WAIT = 60, STEP = 0.05;

/** O eclipse inteiro, amostrado. */
function whole() {
  const e = new LUA.Eclipse({ ...sky, wait: WAIT }), list = [];
  for (; e.phase !== 'over'; e.update(STEP)) list.push({ t: e.clock, light: e.light, gap: e.gap, earth: e.earth, dark: e.dark, phase: e.phase });
  return { e, list };
}
/** Escuro total agora, e assim por muito tempo. */
function darken({ arena }) {
  arena.eclipse.clock = T.eclipse_wait * 2 + T.eclipse_fade + 5;
  assert.ok(arena.eclipse.dark);
}

test('o Sol some e volta uma vez só, na hora marcada, e a luz nunca dá salto', () => {
  const { e, list } = whole(), dark = list.filter(s => s.light === 0), first = list.find(s => s.light < 1);
  assert.ok(Math.abs(first.t - WAIT) < 0.2, 'começou aos ' + first.t.toFixed(1));
  const seconds = dark.length * STEP, all = list.filter(s => s.light < 1).length * STEP;
  console.log(`  escuro total por ${seconds.toFixed(0)} s; do primeiro contato ao último, ${all.toFixed(0)} s`);
  assert.ok(Math.abs(seconds - T.eclipse_total) < 0.3 && Math.abs(all - T.eclipse_total - 2 * T.eclipse_fade) < 0.5);
  const flips = list.filter((s, i) => i && s.dark !== list[i - 1].dark).length;
  assert.strictEqual(flips, 2);
  const jump = Math.max(...list.map((s, i) => i ? Math.abs(s.light - list[i - 1].light) : 0));
  assert.ok(jump < 1.3 * STEP / T.eclipse_fade * 1.3, 'salto de ' + jump);
  assert.strictEqual(e.light, 1);
});
test('com meio disco coberto chega metade da luz, e a conta é a da área', () => {
  const e = new LUA.Eclipse({ ...sky, wait: WAIT });
  e.clock = WAIT + T.eclipse_fade / 2;
  assert.ok(Math.abs(e.light - 0.5) < 1e-6);
  // área do pedaço descoberto, somada em tiras: a borda da Terra corta o disco a x raios do meio dele
  for (const part of [0.2, 0.35, 0.8]) {
    e.clock = WAIT + T.eclipse_fade * part;
    const x = 1 - 2 * part;
    let area = 0;
    for (let s = -1 + 5e-4; s < x; s += 1e-3) area += 2 * Math.sqrt(1 - s * s) * 1e-3;
    assert.ok(Math.abs(e.light - area / Math.PI) < 2e-3, `${e.light} e ${area / Math.PI}`);
  }
});
test('a Terra anda pela eclíptica, sempre acima do horizonte, e volta para o lugar dela', () => {
  const { e, list } = whole(), plane = V.norm(V.cross(sky.sun, sky.earth));
  assert.ok(list.every(s => Math.abs(V.dot(s.earth, plane)) < 1e-9 && Math.abs(V.len(s.earth) - 1) < 1e-9));
  const low = Math.min(...list.map(s => Math.asin(s.earth[1]))) / DEG;
  assert.ok(low > sky.earthRadius / DEG, `desceu a ${low.toFixed(1)} graus`);
  assert.ok(V.dist(list[0].earth, sky.earth) < 1e-9 && V.dist(e.earth, sky.earth) < 1e-9);
  const quick = Math.max(...list.map((s, i) => i ? Math.abs(s.gap - list[i - 1].gap) / STEP : 0)) / DEG;
  console.log(`  no meio do caminho ela anda ${quick.toFixed(1)} graus por segundo; o mais baixo que passa é ${low.toFixed(1)} graus`);
  assert.ok(quick < 7);
});
test('o relógio só anda depois que quem joga tem base, e para quando a partida acaba', () => {
  const d = duel({ gap: 30 });
  d.run(2);
  assert.strictEqual(d.arena.eclipse.clock, 0);
  found(d);
  d.run(2);
  assert.ok(d.arena.eclipse.clock > 1.9);
  d.arena.eclipse.end();
  assert.deepStrictEqual([d.arena.eclipse.light, d.arena.eclipse.phase], [1, 'over']);
});
test('no escuro, farol aceso se vê de longe; apagado, só de perto', () => {
  const d = duel({ gap: 30 }), { arena, a, b } = d, sees = () => arena.sees(b, a.body);
  found(d);
  assert.ok(sees(), 'de dia');
  darken(d);
  assert.ok(!sees(), 'enxergou no escuro');
  a.body.lamp = true;
  assert.ok(sees(), 'farol aceso');
  a.body.lamp = false;
  d.put(a, b.body.pos[0] + T.dark_sight - 1, b.body.pos[2]);
  assert.ok(sees(), 'de perto');
  d.put(a, b.body.pos[0] + T.dark_sight + 1, b.body.pos[2]);
  assert.ok(!sees());
});
test('os adversários acendem o farol conforme escurece e apagam quando o Sol volta', () => {
  const d = duel({ gap: 30 }), { arena, b } = d;
  found(d);
  const lit = clock => {
    arena.eclipse.clock = clock;
    b.brain.lights();
    return b.body.lamp;
  };
  const start = T.eclipse_wait * 2, end = start + 2 * T.eclipse_fade + T.eclipse_total;
  assert.deepStrictEqual([lit(0), lit(start - 1), lit(start + T.eclipse_fade), lit(end + 1)], [false, false, true, false]);
});
test('ladrão de farol apagado: o dono não vê quem foge no escuro, e corre atrás se o farol acende', () => {
  const seen = lamp => {
    const d = duel({ gap: 30 }), { arena, a, b } = d;
    rob(d, a);
    d.put(b, SPOT[0] + 120, SPOT[1]);
    d.put(a, SPOT[0] + 105, SPOT[1]);
    a.body.lamp = lamp;
    const piece = a.team.load, { brain } = b;
    const day = !!brain.weigh(piece);
    darken(d);
    arena.match.clock += 10; // o que ele lembrava de dia já caducou
    return { day, dark: !!brain.weigh(piece) };
  };
  assert.deepStrictEqual([seen(false), seen(true)], [{ day: true, dark: false }, { day: true, dark: true }]);
});
test('quem some da vista ainda é procurado onde foi visto, por pouco tempo', () => {
  const d = duel({ gap: 30 }), { arena, a, b } = d, { brain } = b;
  found(d);
  const last = brain.track(a.body).pos.slice();
  darken(d);
  d.put(a, a.body.pos[0] + 40, a.body.pos[2]);
  assert.ok(V.dist(brain.track(a.body).pos, last) < 1e-9, 'adivinhou para onde ele foi');
  arena.match.clock += 3;
  assert.strictEqual(brain.track(a.body), null);
});
test('sem ver o dono, a base parece vazia e dá mais vontade de roubar', () => {
  const d = duel({ gap: 30 }), { arena, a, b } = d, { brain } = b;
  found(d);
  const [x, z] = a.team.base, piece = arena.match.pieces.find(p => p.owner === a.team);
  d.put(a, x + 1, z);
  d.put(b, x + 30, z);
  const day = brain.weigh(piece).score;
  darken(d);
  arena.match.clock += 10;
  const night = brain.weigh(piece).score;
  console.log(`  de dia vale ${(day * 100).toFixed(1)}, no escuro ${(night * 100).toFixed(1)}`);
  assert.ok(night > day * 2);
});
