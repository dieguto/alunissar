// PROTOTYPE - NOT FOR PRODUCTION
// As regras do pique-bandeira, sem corpo nem mundo: base, roubo, entrega, quem pega quem e quem ganha.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const LUA = require('./load.js')('js/game/match.js');
const RING = 8, GAP = 36, SHIELD = 2, LOCK = 20, APART = 90;
const RULES = { ring: RING, gap: GAP, shield: SHIELD, lock: LOCK };

/** Partida com `n` nações, todas de base fincada a 90 m uma da outra, em pé e dentro da própria base. */
function match(n) {
  const m = new LUA.Match({ nations: CONFIG.nations.slice(0, n), ...RULES });
  for (const t of m.teams) {
    m.leave(t);
    m.found(t, t.index * APART, 0);
    stand(t, t);
  }
  m.events.length = 0;
  return m;
}
/** Põe a pessoa a `off` metros do centro da base de `where`. */
const stand = (t, where, off = 0) => { t.at = [where.base[0] + off, 0, where.base[1]]; };
const own = (m, t) => m.pieces.find(p => p.owner === t);
const types = m => m.events.map(e => e.type);
/** `thief` arranca a bandeira de `from` e finca na própria base. */
const raid = (m, thief, from) => {
  m.take(thief, own(m, from));
  m.deliver(thief);
};

test('ganha quem junta metade das nações mais uma, contando a própria bandeira', () => {
  assert.deepStrictEqual([2, 3, 4, 5, 6].map(LUA.Match.goal), [2, 2, 3, 3, 4]);
});
test('a primeira bandeira vira a base e já conta; outra base não nasce perto demais', () => {
  const m = new LUA.Match({ nations: CONFIG.nations.slice(0, 2), ...RULES }), [a, b] = m.teams;
  assert.strictEqual(m.denyTake(b, {}), 'noBase');
  m.found(a, 10, 20);
  assert.deepStrictEqual([a.base, m.score(a), types(m)], [[10, 20], 1, ['base']]);
  assert.ok(!m.roomAt([10 + GAP - 1, 0, 20]) && m.roomAt([10 + GAP, 0, 20]));
});
test('cada bandeira trazida soma um ponto, e a que chega à meta encerra a partida uma vez só', () => {
  const m = match(4), [a, b, c, d] = m.teams;
  raid(m, a, b);
  assert.deepStrictEqual([m.score(a), m.score(b), m.winner], [2, 0, null]);
  raid(m, a, c);
  assert.strictEqual(m.winner, a);
  raid(m, a, d);
  assert.strictEqual(types(m).filter(t => t === 'win').length, 1);
  assert.strictEqual(a.captures, 3);
});
test('no placar a própria bandeira vem na frente das trazidas', () => {
  const m = match(3), [a, b] = m.teams, mine = own(m, a);
  raid(m, a, b);
  m.take(b, mine); // levam a minha, e eu trago de volta
  m.drop(b);
  m.take(a, mine);
  m.deliver(a);
  assert.deepStrictEqual(m.held(a).map(p => p.owner), [a, b]);
});
test('só pega bandeira quem tem mãos livres, e nunca a que já está na própria base', () => {
  const m = match(3), [a, b, c] = m.teams;
  assert.strictEqual(m.denyTake(a, own(m, a)), 'mine');
  assert.strictEqual(m.denyTake(a, own(m, b)), null);
  m.take(a, own(m, b));
  assert.strictEqual(m.denyTake(a, own(m, c)), 'full');
  assert.strictEqual(m.denyTake(c, own(m, b)), 'taken');
});
test('trouxe uma bandeira: a base inteira fica trancada por um tempo, e depois volta a poder ser roubada', () => {
  const m = match(4), [a, b, c] = m.teams, mine = own(m, a), prize = own(m, b);
  assert.strictEqual(m.denyTake(c, mine), null, 'fincar a primeira não tranca');
  raid(m, a, b);
  assert.deepStrictEqual([m.denyTake(b, prize), m.denyTake(c, mine), m.denyTake(a, mine)], ['locked', 'locked', 'mine']);
  m.update(LOCK - 1);
  assert.deepStrictEqual([m.denyTake(b, prize), a.lock.toFixed(1)], ['locked', '1.0']);
  m.update(1.01);
  assert.deepStrictEqual([m.denyTake(b, prize), m.denyTake(c, mine), a.lock], [null, null, 0]);
});
test('o cadeado é da base, não de quem levou: a bandeira solta e a base dos outros seguem livres', () => {
  const m = match(4), [a, b, c, d] = m.teams;
  raid(m, a, b);
  assert.strictEqual(m.denyTake(c, own(m, d)), null);
  m.take(a, own(m, d));
  m.drop(a);
  assert.strictEqual(m.denyTake(c, own(m, d)), null);
});
test('dentro do próprio círculo ninguém é pego, nem levando bandeira', () => {
  const m = match(3), [a, b, c] = m.teams;
  m.take(a, own(m, b));
  stand(a, a, RING - 0.1);
  assert.ok(!m.risk(a, b) && !m.risk(a, c) && !m.risk(a, b, true));
});
test('fora do círculo, quem leva bandeira pode ser pego por qualquer um', () => {
  const m = match(3), [a, b, c] = m.teams;
  m.take(a, own(m, b));
  stand(a, a, RING + 0.1);
  assert.ok(m.risk(a, b) && m.risk(a, c));
});
test('sem bandeira, só o dono do círculo pega quem entrou nele', () => {
  const m = match(3), [a, b, c] = m.teams;
  stand(a, b, RING - 0.1);
  assert.ok(m.risk(a, b) && !m.risk(a, c));
  stand(a, b, RING + 0.1);
  assert.ok(!m.risk(a, b), 'no meio do caminho ninguém é de ninguém');
});
test('quem é pego cai, e a bandeira passa para as costas de quem pegou', () => {
  const m = match(3), [a, b, c] = m.teams, piece = own(m, b);
  m.take(a, piece);
  assert.ok(m.catch(c, a));
  assert.deepStrictEqual([a.load, a.down, a.losses, c.load, c.catches, piece.carrier], [null, true, 1, piece, 1, c]);
  assert.ok(!m.risk(a, c), 'quem está no chão não é pego de novo');
});
test('quem já leva uma, ou é o robô, derruba mas não fica com a bandeira', () => {
  const m = match(4), [a, b, c, d] = m.teams;
  m.take(a, own(m, b));
  m.take(c, own(m, d));
  assert.strictEqual(m.catch(c, a), false);
  assert.deepStrictEqual([own(m, b).carrier, own(m, b).home, c.load], [null, null, own(m, d)]);
  m.rose(a);
  m.take(a, own(m, b));
  assert.strictEqual(m.catch(d, a, false), false);
  assert.strictEqual(own(m, b).carrier, null);
});
test('quem ainda não fincou a base derruba o ladrão, mas não fica com a bandeira: não teria aonde a levar', () => {
  const m = new LUA.Match({ nations: CONFIG.nations.slice(0, 3), ...RULES }), [a, b, c] = m.teams;
  for (const t of m.teams) m.leave(t);
  m.found(a, 0, 0);
  m.found(b, APART, 0);
  m.take(a, own(m, b));
  stand(a, a, APART / 2);
  assert.ok(m.risk(a, c), 'quem leva bandeira pode ser pego por qualquer um');
  assert.strictEqual(m.catch(c, a), false);
  assert.deepStrictEqual([a.down, a.load, c.load, own(m, b).carrier, own(m, b).home], [true, null, null, null, null]);
});
test('dois ladrões de frente um para o outro: cai quem chega com menos força', () => {
  const m = match(4), [a, b, c, d] = m.teams;
  m.take(a, own(m, c));
  m.take(b, own(m, d));
  for (const t of [a, b]) stand(t, c, 40);
  assert.strictEqual(m.meet(a, b, 1).victim, b);
  assert.strictEqual(m.meet(a, b, -1).victim, a);
});
test('ao levantar há uma folga: não pega nem é pego', () => {
  const m = match(2), [a, b] = m.teams;
  stand(a, b);
  m.catch(b, a);
  m.rose(a);
  assert.strictEqual(m.meet(a, b, 0), null);
  m.update(SHIELD + 0.01);
  assert.strictEqual(m.meet(a, b, 0).victim, a);
});
test('bandeira derrubada pelo jato deixa de contar até ser fincada de novo', () => {
  const m = match(2), [a, b] = m.teams, piece = own(m, a);
  m.topple(piece);
  assert.deepStrictEqual([m.score(a), m.denyTake(b, piece), m.denyTake(a, piece)], [0, null, null]);
  m.take(a, piece);
  m.deliver(a);
  assert.strictEqual(m.score(a), 1);
});
