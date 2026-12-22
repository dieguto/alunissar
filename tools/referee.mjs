// PROTOTYPE - NOT FOR PRODUCTION
// Arruma o campo do pique-bandeira para testes e fotos: começa a partida com todas as bases fincadas, para os
// adversários e põe cada um onde for preciso. O que acontece depois é o jogo que decide.

/** Roda na página e cria `ref`, que arruma o campo para cada teste. */
function referee() {
  const { game, play, LUA } = window, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const ref = window.ref = {
    flat,
    get rules() { return game.rules; },
    get match() { return game.rules.match; },
    get sides() { return game.rules.arena.sides; },
    get me() { return game.rules.home; },
    toast: () => document.getElementById('toast').textContent,
    /** Partida já no chão, todas as bases fincadas, e daí em diante só quem joga decide. */
    start(n) {
      game.begin({ nations: n, landed: true });
      play.step(1.5);
      play.go(0, -18, 1, 30);
      play.step(0.6);
      play.tap('KeyF');
      play.step(60, [], () => ref.match.teams.every(t => t.base) && !ref.sides.some(s => s.body.busy));
      for (const s of ref.sides.slice(1)) s.brain.update = (dt, g) => s.body.update(dt, s.prey ? ref.after(s) : LUA.still, g);
    },
    /** Comando de quem corre atrás de `s.prey`. */
    after(s) {
      const [a, b] = [s.body.pos, s.prey.body.pos], far = flat(a, b) || 1;
      return { move: [(b[0] - a[0]) / far, (b[2] - a[2]) / far], run: true, jump: false };
    },
    /** Põe alguém a (dx, dz) metros do centro da base de `base`. */
    put(side, base, dx, dz, yaw = 0) {
      const flag = side.body.load, [x, z] = base.team.base;
      side.body.place(x + dx, z + dz, yaw);
      if (flag) side.body.receive(flag);
    },
    /** Tira o dono de casa: fica a `far` metros da base dele, do lado oposto ao da minha. */
    away(side, far) {
      const [x, z] = side.team.base, [mx, mz] = ref.me.team.base, l = Math.hypot(x - mx, z - mz);
      ref.put(side, side, (x - mx) / l * far, (z - mz) / l * far);
    },
    /** A bandeira de `owner` já nas costas de `side`, sem o gesto. */
    give(side, owner) {
      const piece = ref.match.pieces.find(p => p.owner === owner.team);
      ref.match.take(side.team, piece);
      side.body.receive(piece.flag);
    },
  };
}

/** Põe `ref` na página de um jogo aberto por openGame(). */
export const callReferee = page => page.eval(`(${referee})(); 0`);
