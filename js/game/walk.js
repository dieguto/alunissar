// PROTOTYPE - NOT FOR PRODUCTION
// A pé na Lua: a escada da nave, e a caminhada no corpo do astronauta ou do Caramelo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp } = M;
  const EYES = { up: 1.5, lying: 0.6, dog: 0.72 }; // m: altura que a câmera de fora mira em cada situação
  const PLANT_VIEW = 0.75; // rad: a câmera vai para o lado do gesto de fincar
  const HULLS = 30;        // m: naves até onde a câmera desvia
  const RISE = { ...LUA.still, move: [0, -1] }; // querer andar é o que faz levantar

  // ---- escada -------------------------------------------------------------------------------------------------
  class Ladder extends LUA.Mode {
    /** @param {{down: boolean}} o */
    enter({ down }) {
      const { game, world } = this, { ship, astronaut } = world;
      this.down = down;
      this.ladder = ship.ladder();
      this.s = down ? 0 : this.ladder.total;
      this.wait = down ? 0.5 : 0.15;
      this.rung = -1;
      this.done = false;
      ship.want.hatch = 1;
      if (down) ship.hatch = 1;
      game.audio.play('hatch');
      world.showAstronaut = true;
      astronaut.place(this.ladder.at(this.s)[0], this.ladder.at(this.s)[2], this.ladder.yaw);
      game.hud.show(true);
      game.hud.prompts([]);
      world.marks = [];
      this.move(1 / 60);
      if (down) {
        game.camera.cut();
        this.shoot(1 / 60);
      }
    }

    focus() { return this.world.astronaut.pos; }

    move(dt) {
      const { ship, astronaut } = this.world;
      ship.climb(dt, astronaut, this.ladder, this.s);
    }

    shoot(dt) {
      const p = this.world.astronaut.pos, l = this.world.ship.lander;
      this.game.camera.still(dt, l.point([-3.7, -1.75, -7.6]), [p[0], p[1] + 1.05, p[2]], 46, p);
    }

    update(dt) {
      const { game, world } = this;
      this.wait -= dt;
      const quick = game.hands.down('Space')
        || game.hands.down('KeyW')
        || game.hands.down('KeyS')
        || game.hands.down('ShiftLeft')
        ? 1.9
        : 1;
      if (this.wait <= 0) {
        this.s = clamp(this.s + (this.down ? 1 : -1) * LUA.tune.climb_speed * quick * dt, 0, this.ladder.total);
      }
      const rung = Math.floor(this.s / 0.31);
      if (rung !== this.rung) {
        if (this.rung >= 0) game.audio.play('ladder');
        this.rung = rung;
      }
      this.move(dt);
      this.shoot(dt);
      this.lamps = [world.ship.headlight()];
      if (this.done || this.s > 0 && this.s < this.ladder.total || this.wait > 0) return;
      this.done = true;
      if (this.down) {
        game.go('walk', { landed: true });
      } else {
        game.fadeTo(() => {
          world.ship.want.hatch = 0;
          game.radio.say('aboard');
          game.go('flight', {});
        });
      }
    }

    sound() { return { mode: 'walk', effort: 0.35 }; }
  }

  // ---- caminhada: astronauta ou robô -----------------------------------------------------------------------------
  class Walk extends LUA.Mode {
    /** @param {{landed?: boolean}} o landed: acabou de descer a escada */
    enter({ landed = false }) {
      const { game, world } = this, { astronaut } = world;
      Object.assign(this, {
        who: 'astronaut', first: false, zoom: 1, near: 0.1, cold: 0, warned: false, aloft: false, tall: EYES.up, toss: 0,
        gaze: 0, chore: null, held: false,
      });
      const foot = world.ship.ladder().foot;
      astronaut.walker.place(foot[0], foot[2], world.ship.yaw + Math.PI);
      world.showAstronaut = true;
      game.hud.show(true);
      game.camera.yaw = astronaut.yaw - 0.35;
      game.camera.pitch = -0.12;
      game.camera.reach = LUA.tune.camera_distance;
      if (landed) game.camera.glide(1.6); else game.camera.cut();
      game.rules.onFoot(landed);
      game.hud.hints(game.rules.hints.astronaut, 22);
    }

    leave() {
      for (const a of [this.world.astronaut, this.world.robot]) a.behindEyes(false);
      this.game.look.frost = 0;
      this.game.hud.visor(false);
      this.game.hud.prompts([]);
    }

    get me() { return this.world[this.who]; }
    focus() { return this.me.pos; }
    get sight() {
      const { pose, focus } = this.game.camera;
      return this.first ? null : { eye: pose.eye, at: focus, who: this.me };
    }

    update(dt) {
      const { game, world } = this, { hands, camera } = game, { astronaut, robot } = world, g = LUA.tune.gravity;
      this.look(dt, this.first ? -1.3 : -1.15, this.first ? 1.3 : 0.85);
      this.zoom = clamp(this.zoom * (1 + hands.wheel * 0.12), 0.4, 2.6);
      this.keys();
      const me = this.me, stick = hands.stick(), moving = Math.hypot(...stick) > 0.1;
      const command = this.toil(dt, moving) || this.steer(stick, moving);
      me.looking = {
        yaw: clamp(M.angle(me.yaw, camera.yaw), -1.1, 1.1),
        pitch: clamp(camera.pitch * 0.7 + 0.08, -0.6, 0.6),
      };
      if (me === robot) astronaut.lookAt(robot.body.head().pos);
      // quem ficou sozinho no chão se levanta sem que ninguém peça
      const mine = astronaut.update(dt, me === astronaut ? command : astronaut.lying ? RISE : LUA.still, g);
      const his = robot.live(dt, me === robot ? { command } : { target: astronaut.pos }, g);
      for (const flag of [mine, his]) if (flag) game.rules.planted(flag);
      this.stunts();
      if (world.ship.bay === 1) robot.leave();
      game.fence(astronaut.pos, astronaut.walker.vel, 1);
      game.fence(robot.pos, robot.walker.vel, 1);
      game.mission.stats[me === robot ? 'robot' : 'walked'] += me.walker.speed * dt;
      if (moving) camera.settle(dt, me.yaw, 1);
      this.chill(dt);
      this.arrive(dt);
      this.shoot(dt);
      this.prompt();
    }

    // ---- teclas
    /** O que as mãos pedem ao corpo neste quadro. @param {number[]} stick [direita, frente] */
    steer(stick, moving) {
      const { game, me, cold } = this, { hands, camera } = game, person = me.kind === 'astronaut';
      const slow = person ? 1 - 0.65 * cold : 1, turned = Math.abs(M.angle(me.yaw, camera.yaw)) > 0.9;
      return {
        move: camera.toWorld(stick).map(v => v * slow),
        run: (hands.down('ShiftLeft') || hands.down('ShiftRight')) && (!person || cold < 0.5),
        jump: hands.down('Space'),
        face: this.first && (moving || turned) ? camera.yaw : undefined,
      };
    }

    keys() {
      const { game } = this, { hands } = game, me = this.me;
      if (hands.hit('KeyV')) {
        this.first = !this.first;
        game.camera.glide(0.35);
        game.hud.toast(LUA.text.views[!this.first ? 'third' : me.kind === 'robot' ? 'snout' : 'first'], 1.4);
      }
      if (hands.hit('KeyL')) {
        me.lamp = !me.lamp;
        game.audio.play('ui');
      }
      if (hands.hit('KeyC')) {
        if (me.kind === 'robot') me.bark(); else me.wave();
      }
      if (hands.hit('KeyB')) this.pickFlag();
      if (hands.hit('KeyF')) this.work();
      if (hands.hit('KeyR')) this.swap();
      if (hands.hit('KeyE') && this.canBoard()) this.board();
    }

    /** Próximo desenho de bandeira, entre os que esta partida deixa. */
    pickFlag() {
      const { game } = this, list = game.rules.designs();
      if (!list.length) {
        this.refuse('chosen');
        return;
      }
      game.design = list[(list.indexOf(game.design) + 1) % list.length];
      game.audio.play('ui');
      game.hud.flagChoice(LUA.flagDesigns[game.design]);
    }

    // ---- serviço com as mãos
    /** Tecla F: o que as mãos podem fazer aqui quem sabe é a regra da partida. */
    work() {
      if (this.chore || this.me.busy) return;
      const job = this.game.rules.job(this.me);
      if (!job) return;
      if (job.why) {
        this.refuse(job.why);
        return;
      }
      this.chore = job.chore;
      this.held = true;
    }

    refuse(why) {
      this.game.hud.toast(LUA.text.deny[why], 1.8);
      this.game.audio.play('uiBack');
    }

    /**
     * O serviço em curso. Quem já tinha soltado o direcional e empurra de novo, ou pula, desiste: dá para largar uma
     * bandeira arrancada pela metade quando o dono aparece.
     * @returns {object|null} o comando do corpo, ou null se as mãos estão livres
     */
    toil(dt, moving) {
      const { hands } = this.game;
      this.held = this.held && moving;
      if (moving && !this.held || hands.hit('Space')) {
        this.me.quit();
        this.chore = null;
      }
      if (!this.chore) return null;
      const order = this.chore.update(dt), { why } = this.chore;
      if (order) return order;
      this.chore = null;
      if (why) this.refuse(why);
      return null;
    }

    // ---- o que os corpos fizeram
    /** Pulo, mortal que deu certo, tropeço e tombo. A regra da partida também fica sabendo. */
    stunts() {
      const { game, world } = this, { stats } = game.mission, say = LUA.text.stunts, { robot } = world;
      const aloft = this.me.walker.leapt;
      if (aloft && !this.aloft) stats.jumps++;
      this.aloft = aloft;
      for (const e of world.astronaut.events.splice(0)) {
        if (e.type === 'landed') {
          stats.flips += e.turns;
          game.hud.toast(e.how === 'clean' ? say.flip(e.turns, e.back) : say.stumble, 2);
        } else if (e.type === 'fall') {
          stats.falls++;
          this.chore = null;
          game.camera.kick(0.04);
          if (robot.out && V.dist(robot.pos, world.astronaut.pos) < 30) robot.bark();
        }
        game.rules.happened(e);
      }
    }

    arrive(dt) {
      const { game } = this, { radio, rules } = game;
      rules.visit(this.me);
      if (game.day < 0.05 && !this.me.lamp) radio.say('dark', { once: true });
      this.gaze = game.seesEarth() ? this.gaze + dt : 0;
      if (rules.calm && this.gaze > 1.5) radio.say('earth', { once: true, when: () => game.seesEarth() });
    }

    // ---- robô
    swap() {
      const { game, world } = this, { robot, ship, astronaut } = world;
      if (this.me.busy) return;
      this.chore = null;
      const far = V.dist(robot.pos, astronaut.pos);
      if (this.who === 'astronaut' && robot.state === 'stowed') {
        const k = ship.kennel();
        robot.stow(k.at, k.yaw);
        ship.openBay();
        game.radio.say('robotHere', { urgent: true });
        game.radio.say(game.rules.calm ? 'robotOn' : 'robotRace', { once: true });
      }
      const go = () => {
        this.who = this.who === 'astronaut' ? 'robot' : 'astronaut';
        this.me.lookAhead();
        game.camera.yaw = robot.state === 'stowed' ? robot.home.yaw + 2.6 : this.me.yaw;
        game.camera.pitch = -0.14;
        game.hud.hints(game.rules.hints[this.who], 9);
        if (this.who === 'robot') game.audio.play('scan');
      };
      if (far > 70) {
        game.fadeTo(() => {
          go();
          game.camera.cut();
          this.shoot(1 / 60);
        });
      } else {
        go();
        game.camera.glide(0.9);
      }
    }

    // ---- nave
    canBoard() {
      if (!this.game.rules.calm || this.who !== 'astronaut' || this.me.busy) return false;
      const foot = this.world.ship.ladder().foot, p = this.world.astronaut.pos;
      return Math.hypot(foot[0] - p[0], foot[2] - p[2]) < 1.9;
    }

    board() {
      const { game, world } = this, { robot, ship } = world;
      game.fadeTo(() => {
        if (robot.state !== 'stowed') {
          robot.state = 'stowed';
          game.audio.play('robotOff');
          game.radio.say('stowed', { once: true });
        }
        robot.walker.solids = robot.solidsOut;
        ship.closeBay();
        ship.bay = 0;
        game.go('ladder', { down: false });
        game.camera.cut();
      });
    }

    // ---- frio de Boitatá
    chill(dt) {
      const { game, world } = this;
      const site = game.mission.sites.find(s => s.robot);
      const p = world.astronaut.pos;
      const dark = site
        && Math.hypot(p[0] - site.x, p[2] - site.z) < 66
        && world.terrain.sunlight(p[0], p[1] + 1.5, p[2]) < 0.05;
      this.cold = clamp(this.cold + (dark ? dt / LUA.tune.cold_time : -dt / 5), 0, 1);
      if (this.cold > 0.22 && !this.warned) {
        this.warned = true;
        game.radio.say('cold', { urgent: true });
      }
      if (this.cold === 0) this.warned = false;
      game.look.frost = this.who === 'astronaut' ? this.cold * 0.85 : 0;
      if (this.cold < 1 || game.fading) return;
      game.fadeTo(() => {
        const a = Math.atan2(-site.z, -site.x);
        const x = site.x + 82 * Math.cos(a);
        const z = site.z + 82 * Math.sin(a);
        world.astronaut.place(x, z, Math.atan2(-(site.x - x), -(site.z - z)));
        this.cold = 0.5;
        game.camera.yaw = world.astronaut.yaw;
        game.camera.cut();
        game.radio.say('rescued', { urgent: true });
      });
    }

    // ---- câmera e teclas do momento
    shoot(dt) {
      const { game, world } = this;
      const { camera } = game;
      const me = this.me, other = me === world.robot ? world.astronaut : world.robot;
      const T = LUA.tune;
      const loose = !!(me.fallen || me.flip);
      this.tall = M.damp(this.tall, me.kind === 'robot' ? EYES.dog : me.fallen ? EYES.lying : EYES.up, 3.5, dt);
      this.toss = M.damp(this.toss, loose ? 1 : 0, 9, dt);
      const h = me.body.head();
      me.behindEyes(this.first);
      other.behindEyes(false);
      game.hud.visor(this.first && this.who === 'astronaut');
      this.near = this.first ? 0.06 : 0.1;
      if (this.first) {
        // no mortal e no tombo o olho gira junto com o capacete
        const fwd = V.norm(V.lerp(camera.fwd, h.fwd, this.toss)), up = V.norm(V.lerp([0, 1, 0], h.up, this.toss));
        camera.eye(dt, V.mad(h.pos, h.fwd, 0.06), fwd, up, T.camera_fov * clamp(this.zoom, 0.4, 1.25), me.pos);
      } else {
        // com as mãos na bandeira a câmera dá a volta, para o corpo não tapar o mastro
        if (me.planting && camera.idle > 0.4) camera.yaw = M.dampAngle(camera.yaw, me.yaw + PLANT_VIEW, 2.6, dt);
        camera.orbit(
          dt, V.add(me.pos, [0, this.tall, 0]), T.camera_distance * (me.kind === 'robot' ? 0.72 : 1) * this.zoom,
          T.camera_fov, world.hulls(me.pos[0], me.pos[2], HULLS)
        );
      }
      world.marks = game.rules.marks(me.pos);
      this.lamps = [me, other].filter(a => a.lamp).map(a => a.beam());
      if (this.first && me.lamp) this.lamps[0].dir = camera.pose.fwd;
      if (V.dist(me.pos, world.ship.lander.pos) < 60) this.lamps.push(world.ship.headlight());
    }

    prompt() {
      const { hud, rules } = this.game, me = this.me;
      if (me.lying) hud.prompts([['Espaço', 'Levantar']]);
      else hud.prompts([...(this.canBoard() ? [['E', 'Subir na nave']] : []), ...(this.chore ? [] : rules.prompts(me))]);
    }

    sound() {
      const { robot, astronaut } = this.world;
      return {
        mode: this.who === 'robot' ? 'robot' : 'walk',
        effort: astronaut.effort,
        cold: this.who === 'astronaut' ? this.cold : 0,
        robotSpeed: robot.walker.speed,
        near: robot.state === 'stowed' ? 0 : this.world.fx.loud(robot.pos),
      };
    }
  }

  Object.assign(LUA.modes, { ladder: Ladder, walk: Walk });
})();
