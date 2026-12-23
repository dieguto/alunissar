// PROTOTYPE - NOT FOR PRODUCTION
// O empurrão, só a conta. Com a luva pressurizada um soco quase não tem força: o que funciona é esticar os dois braços
// contra o corpo do outro. Daí em diante manda a terceira lei, e os dois levam o mesmo impulso, cada um para o seu lado:
//
//   J = braços + (1 + e) · m1·m2 / (m1 + m2) · velocidade com que se aproximam
//
// Quem leva cai se o ponto de captura (Hof e outros, 2005) ficar mais longe do que as pernas buscam: é onde o pé tem de
// pisar para o corpo parar em cima dele, a v·√(h/g) metros. Com a gravidade da Lua ele fica 2,5 vezes mais longe que na
// Terra, e por isso um empurrão que aqui faria alguém dar um passo, lá derruba.
//
// Os corpos são atores de crew.js: { pos, ahead, walker: { vel, spec: { mass, height } } }.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp } = M;
  const CONE = Math.cos(58 * M.DEG); // até este ângulo da frente os braços alcançam
  const WAIST = 1.05;                // m: altura do centro de massa, que gira em volta do pé

  /** De um corpo a outro, na horizontal: { way, far }. */
  function between(a, b) {
    const d = [b.pos[0] - a.pos[0], 0, b.pos[2] - a.pos[2]], far = Math.hypot(d[0], d[2]);
    return { far, way: far > 1e-6 ? V.mul(d, 1 / far) : a.ahead };
  }

  LUA.push = {
    between,

    /** Os braços esticados de `a` encostam em `b`? Quem passa por cima não é alcançado. */
    reaches(a, b) {
      const T = LUA.tune, { way, far } = between(a, b), tall = Math.min(T.touch_height, b.walker.spec.height);
      return far < T.push_reach && V.dot(a.ahead, way) > CONE && Math.abs(a.pos[1] - b.pos[1]) < tall;
    },

    /**
     * Quanto cada um ganha de velocidade quando `a` empurra `b`.
     * @returns {{kick: number[], back: number[]}} m/s na horizontal: o que `b` leva e o que volta para `a`
     */
    trade(a, b) {
      const T = LUA.tune, { way } = between(a, b), [m1, m2] = [a, b].map(o => o.walker.spec.mass);
      const closing = Math.max(0, V.dot(V.sub(a.walker.vel, b.walker.vel), way));
      const j = T.push_impulse + (1 + T.push_bounce) * m1 * m2 / (m1 + m2) * closing;
      return { kick: V.mul(way, j / m2), back: V.mul(way, -j / m1) };
    },

    /** O tranco: cada corpo leva a sua parte. @returns {boolean} `b` caiu? */
    strike(a, b) {
      const { kick, back } = LUA.push.trade(a, b);
      a.recoil(back, b);
      return b.pushed(kick);
    },

    /** Ritmo do pêndulo que é um corpo em pé, em 1/s. */
    beat: () => Math.sqrt(LUA.tune.gravity / WAIST),
    /** A que distância fica o ponto de captura de quem ganhou `speed` m/s. */
    stride: speed => speed / LUA.push.beat(),

    /**
     * Quem `me` empurraria agora: o mais perto no rumo `dir`, contando que virar também leva tempo.
     * @param {number[]} dir unitário, na horizontal @param {object[]} people @param {number} [reach] até onde procurar (m)
     */
    pick(me, dir, people, reach = 2.6) {
      let best = null, least = reach;
      for (const who of people) {
        if (who === me) continue;
        const { way, far } = between(me, who), turn = Math.acos(clamp(V.dot(dir, way), -1, 1));
        const cost = far + 0.5 * turn;
        if (turn < 1.75 && cost < least) [best, least] = [who, cost];
      }
      return best;
    },
  };
})();
