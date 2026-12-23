// PROTOTYPE - NOT FOR PRODUCTION
// Fim do pique-bandeira: a câmera dá a volta na base de quem venceu, com a Terra atrás, e o cartão traz os números. O
// enquadramento sai de onde as bandeiras ficaram: todas cabem no pedaço da tela que o cartão deixa livre.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3;
  const ORBIT = { near: 7.5, far: 21, up: 1.25, pitch: -0.05, from: 0.45, spin: 0.045 }; // m, m, m, rad, rad antes da Terra e rad/s
  const SIDE = 0.94;  // quanto da tela se usa, do meio (0) à beirada (1)
  const MARGIN = 1.3; // m em volta dos mastros, para o pano e para quem comemora
  const CARD = 2.4;   // s até o cartão
  const SLIDE = 3;    // 1/s para a câmera abrir espaço para ele
  const HULLS = 30;   // m
  const RISE = { ...LUA.still, move: [0, -1] };

  /** Círculo que cobre todas as bandeiras. @param {number[][]} spots @returns {{x: number, z: number, r: number}} */
  function around(spots) {
    const span = i => [Math.min(...spots.map(p => p[i])), Math.max(...spots.map(p => p[i]))];
    const [x, z] = [span(0), span(2)].map(([a, b]) => (a + b) / 2);
    return { x, z, r: Math.max(...spots.map(p => Math.hypot(p[0] - x, p[2] - z))) + MARGIN };
  }

  /**
   * De onde um círculo cabe inteiro entre a beirada esquerda da tela e `edge`, centrado entre as duas.
   * @param {number} r m @param {number} half tangente de meia largura da tela @param {number} edge de -1 a 1
   * @returns {{reach: number, aside: number}} m até ele, e m que a mira fica à direita do centro dele
   */
  function frame(r, half, edge) {
    const mid = (edge - SIDE) / 2 * half, turn = Math.atan(mid);
    const fits = d => {
      const wide = Math.asin(Math.min(1, r / (d * Math.hypot(1, mid))));
      return turn - wide > -Math.atan(SIDE * half) && turn + wide < Math.atan(edge * half);
    };
    let reach = ORBIT.near;
    while (reach < ORBIT.far && !fits(reach)) reach += 0.25;
    return { reach, aside: -mid * reach };
  }

  class Finale extends LUA.Mode {
    enter() {
      const { game, world } = this, { arena, match, me, home } = game.rules, l = world.ship.lander;
      Object.assign(this, { clock: 0, turns: 0, party: null, shown: false, aside: 0, winner: arena.side(match.winner) });
      this.mine = this.winner === home;
      const { x, z, r } = around(match.held(this.winner.team).map(p => p.flag.pos));
      this.at = [x, world.terrain.height(x, z), z];
      this.wide = r;
      world.showAstronaut = me.out;
      if (l.crashed) l.settle(0, 0, 0); // a reserva chegou
      arena.eclipse.end(); // a festa é de dia, com a Terra atrás
      arena.garage.close(); // e a pé
      for (const who of world.people) who.lamp = false;
      game.hud.show(true);
      game.hud.clear();
      const { reach } = this.frame();
      Object.assign(game.camera, { yaw: LUA.tune.earth_azimuth * M.DEG - ORBIT.from, pitch: ORBIT.pitch, reach, zoom: 1 });
      game.camera.cut();
    }

    leave() { this.game.hud.card(null); }

    focus() { return this.at; }

    /** O enquadramento da base no que o cartão deixa livre agora. */
    frame() {
      const half = Math.tan(LUA.tune.camera_fov * M.DEG / 2) * innerWidth / innerHeight;
      return frame(this.wide, half, Math.min(SIDE, this.game.hud.free));
    }

    update(dt) {
      const { game, world, at } = this, { ship, astronaut, robot } = world, g = LUA.tune.gravity, l = ship.lander;
      this.clock += dt;
      this.look(dt, -1.1, 0.5);
      game.camera.yaw += ORBIT.spin * dt;
      if (!l.landed) { // quem ainda estava no ar pousa sozinho
        l.update(dt, LUA.autopilot(l, [0, 0], world.size), g);
        world.fx.engine(dt, l);
        l.events = [];
      }
      if (world.showAstronaut) {
        const party = this.mine && !astronaut.ride; // quem ainda está descendo do jipe espera
        astronaut.update(dt, astronaut.fallen ? RISE : party ? this.celebrate(dt) : LUA.still, g);
      }
      astronaut.events = [];
      robot.live(dt, { target: astronaut.pos }, g);
      const { reach, aside } = this.frame(), { yaw } = game.camera;
      this.aside = M.damp(this.aside, aside, SLIDE, dt);
      const look = V.add(at, [Math.cos(yaw) * this.aside, ORBIT.up, -Math.sin(yaw) * this.aside]);
      game.camera.orbit(dt, look, reach, LUA.tune.camera_fov, world.hulls(at[0], at[2], HULLS));
      world.marks = game.rules.marks(at);
      if (this.clock > CARD && !this.shown) this.show();
    }

    /** Quem venceu alterna braços para o alto e mortais. */
    celebrate(dt) {
      if (!this.party || this.party.over) this.party = new LUA.Party(this.turns++ % 2 ? 'cheer' : 'flip');
      return this.party.update(dt, this.world.astronaut);
    }

    show() {
      const { game } = this, { match, me } = game.rules, { stats } = game.mission, say = LUA.text.final, num = LUA.number;
      const press = act => () => {
        game.audio.play('ui');
        act();
      };
      this.shown = true;
      game.input.playing = false;
      game.input.free();
      game.hud.card({
        title: say.title(match.winner.nation),
        text: say.text(match.score(match.winner), LUA.clockText(match.clock)),
        rows: [
          ['Você trouxe', say.flags(me.captures)], ['Você derrubou', num(me.catches)], ['Seus tombos', num(stats.falls)],
          ['Seus mortais', num(stats.flips)],
        ],
        actions: [[say.again, press(() => game.again())], [say.home, press(() => game.home())]],
      });
    }

    sound() { return { mode: 'title' }; }
  }

  LUA.modes.finale = Finale;
})();
