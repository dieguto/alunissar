// PROTOTYPE - NOT FOR PRODUCTION
// Os momentos do jogo. Cada modo lê as teclas, manda nos corpos e escolhe a câmera; o jogo troca de um para
// outro: título -> voo -> escada -> caminhada (astronauta ou robô) -> escada -> voo. Voo que dá errado
// passa pela queda e volta.
//   enter(opções) · update(dt) · leave() · near: plano de corte da câmera · focus(): centro das sombras
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { clamp, sat } = M;
  const AMBER = [1, 0.62, 0.18, 0.85], PALE = [1, 0.98, 0.92, 0.35];
  // para onde a câmera de fora olha sozinha durante a descida (rad), e por quantos segundos ela mostra a Terra
  const PITCH = { dawn: -0.02, high: -0.36, low: -0.19 }, DAWN = 5;
  const BELLY = { at: [-1.15, -1.95, 1.15], dir: V.norm([0.12, -1, -0.12]), up: [0, 0, -1] };
  const PLANT_VIEW = 0.75; // rad: a câmera vai para o lado do gesto de fincar
  const STILL = { move: [0, 0], run: false, jump: false }, PATIENCE = 2.5; // s: quanto um pedido de bandeira espera

  class Mode {
    constructor(game) {
      this.game = game;
      this.near = 0.1;
    }

    get world() { return this.game.world; }
    enter() { }
    leave() { }

    look(dt, low, high) { this.game.camera.turn(dt, this.game.glance(dt), [low, high]); }
  }

  // ---- título: a nave pousada, os dois olhando a Terra ---------------------------------------------------------
  class Title extends Mode {
    enter() {
      const { ship, astronaut, robot } = this.world;
      this.near = 0.2;
      this.clock = 0;
      ship.reset();
      ship.lander.settle(0, 0, Math.PI - 0.6);
      ship.hatch = ship.want.hatch = 1;
      this.world.showAstronaut = true;
      astronaut.place(-2.1, 7.1, 0.24);
      robot.stow([-2.9, 0, 7.9], 0.1);
      robot.state = 'free';
      robot.fold = 0;
      robot.idle = 60;
      robot.place(-2.9, 7.9, 0.1);
      this.flag = this.world.raise({ x: -1.45, z: 6.5, yaw: 0.35, design: 0, by: 'astronaut' });
    }

    leave() {
      this.world.flags = this.world.flags.filter(f => f !== this.flag);
      this.world.robot.state = 'stowed';
      this.world.showAstronaut = false;
    }

    focus() { return this.world.astronaut.pos; }

    update(dt) {
      this.clock += dt;
      const { astronaut, robot, terrain } = this.world;
      const { camera } = this.game;
      const sway = Math.sin(this.clock * 0.09);
      astronaut.update(dt, STILL, LUA.tune.gravity);
      robot.live(dt, {}, LUA.tune.gravity);
      const eye = [-1.1 + sway * 0.7, 0, 15 - Math.abs(sway) * 0.3];
      eye[1] = terrain.height(eye[0], eye[2]) + 1.25;
      const a = 0.342 - sway * 0.015;
      camera.still(dt, eye, V.add(eye, [-Math.sin(a), 0.13, -Math.cos(a)]), 38, astronaut.pos);
    }
  }

  // ---- voo ---------------------------------------------------------------------------------------------------
  class Flight extends Mode {
    /** @param {{fresh?: boolean, auto?: boolean}} o fresh: começa a descida do alto; senão a nave já está no chão */
    enter({ fresh = false, auto = false }) {
      const { game, world } = this, { ship } = world, T = LUA.tune;
      this.view = 'chase';
      this.clock = 0;
      this.auto = auto;
      this.called = new Set();
      this.near = 0.25;
      this.target = [0, 0];
      this.zoom = 1;
      this.fresh = fresh;
      this.peek = [0, 0];
      this.lamp = true;
      world.showAstronaut = false;
      ship.want.hatch = 0;
      game.hud.show(true);
      game.hud.card(null);
      game.camera.zoom = 1;
      if (fresh) {
        ship.reset();
        const z = T.start_distance;
        ship.lander.place({ pos: [0, world.terrain.height(0, z) + T.start_height, z], vel: [0, -4, -10] });
        game.camera.yaw = 0;
        game.camera.pitch = PITCH.dawn;
        game.camera.cut();
        game.radio.say('start');
        if (auto) game.radio.say('auto'); else game.radio.say('release');
      } else {
        game.camera.yaw = ship.yaw;
        game.camera.pitch = PITCH.low;
      }
      this.assist = game.menu.settings.assist;
      game.hud.hints(LUA.text.hints[this.assist ? 'flight' : 'manual']);
    }

    leave() {
      this.game.hud.flight(null);
      this.world.showCabin = false;
      for (const f of this.world.flags) f.wind = [0, 0, 0];
    }

    focus() { return this.world.ship.lander.pos; }

    update(dt) {
      const { game, world } = this, { hands } = game, l = world.ship.lander;
      this.clock += dt;
      // de dentro e por baixo da nave, frente é a frente dela, não a da câmera de fora
      if (this.view === 'chase') this.look(dt, -1.45, 0.75); else game.camera.yaw = l.yaw;
      this.zoom = clamp(this.zoom * (1 + hands.wheel * 0.12), 0.5, 2.6);
      if (hands.hit('KeyV')) {
        this.view = { chase: 'belly', belly: 'window', window: 'chase' }[this.view];
        game.hud.toast(LUA.text.views[this.view], 1.4);
      }
      if (hands.hit('KeyL')) this.lamp = !this.lamp;
      if (hands.hit('KeyG')) {
        const on = !game.menu.settings.assist;
        game.menu.change('assist', on);
        game.radio.say(on ? 'assist' : 'manual', { urgent: true });
        game.hud.hints(LUA.text.hints[on ? 'flight' : 'manual']);
      }
      if (l.landed) this.parked(); else this.fly(dt);
      this.shoot(dt);
      this.report();
    }

    /** No chão, com o motor desligado: sair ou decolar. */
    parked() {
      const { game, world } = this;
      game.hud.prompts([['E', 'Sair da nave'], ['Espaço', 'Decolar']]);
      if (game.hands.hit('KeyE')) {
        game.hud.card(null);
        game.fadeTo(() => game.go('ladder', { down: true }));
      } else if (game.hands.hit('Space')) {
        world.ship.lander.launch();
        game.hud.card(null);
        game.radio.say('lift', { urgent: true });
        this.called.clear();
      }
    }

    command(dt) {
      const { game, world } = this;
      const { hands, camera } = game;
      const l = world.ship.lander;
      const stick = hands.stick();
      const up = hands.down('Space');
      const down = hands.down('ShiftLeft') || hands.down('ShiftRight');
      const turn = hands.axis('KeyE', 'KeyQ');
      const touched = up || down || turn || Math.hypot(...stick) > 0.3;
      if (hands.hit('KeyT')) {
        this.auto = !this.auto;
        this.target = this.spot();
        game.radio.say(this.auto ? 'auto' : 'autoOff', { urgent: true });
      } else if (this.auto && touched) {
        this.auto = false;
        game.radio.say('autoOff', { urgent: true });
      }
      if (this.auto) return LUA.autopilot(l, this.target, world.size);
      if (touched && this.fresh) {
        this.fresh = false;
        game.hud.hideHints();
      }
      return game.menu.settings.assist
        ? { assist: true, up, down, turn, move: camera.toWorld(stick) }
        : { assist: false, up, turn, pitch: -stick[1], roll: -stick[0] };
    }

    /** Onde o piloto automático pousa: a zona marcada, se der para chegar; senão, o lugar mais plano por perto. */
    spot() {
      const { terrain, ship, size } = this.world, p = ship.lander.pos;
      if (Math.hypot(p[0], p[2]) < 420) return [0, 0];
      let best = null;
      for (let r = 0; r <= 70; r += 10) for (let a = 0; a < 10; a++) {
        const x = p[0] + r * Math.cos(a * M.TAU / 10);
        const z = p[2] + r * Math.sin(a * M.TAU / 10);
        const flat = terrain.normal(x, z, 4.5)[1];
        const score = flat - r * 0.0006 - (this.world.fixed(x, z, 6).length ? 1 : 0);
        if (!best || score > best.score) best = { score, x, z };
      }
      return [M.wrapDelta(0, best.x, size), M.wrapDelta(0, best.z, size)];
    }

    fly(dt) {
      const { game, world } = this;
      const { ship, fx } = world;
      const l = ship.lander;
      const before = l.altitude;
      l.update(dt, this.command(dt), LUA.tune.gravity);
      fx.engine(dt, l);
      game.fence(l.pos, l.vel, 1.15);
      if (world.blowFlags()) game.radio.say('knocked', { once: true });
      if (l.altitude < 45) game.camera.kick(0.0035 * l.throttle * (1 - l.altitude / 45));
      this.callouts(before, l);
      for (const e of l.events.splice(0)) this.event(e, l);
      game.hud.prompts([]);
    }

    callouts(before, l) {
      const say = (key, now) => {
        if (now && !this.called.has(key)) {
          this.called.add(key);
          this.game.radio.say(key, { urgent: key.startsWith('fuel') });
        }
      };
      const h = l.altitude;
      const left = this.seconds(l);
      say('m100', before > 100 && h <= 100);
      say('m30', before > 30 && h <= 30);
      say('fuel60', left < 60 && h > 8);
      say('fuel30', left < 30 && h > 8);
    }

    event(e, l) {
      const { game } = this;
      if (e.type === 'contact') {
        game.audio.play('contact');
        game.radio.say('contact', { urgent: true });
      }
      if (e.type === 'touch') {
        this.world.fx.touch(l, e.down);
        game.camera.kick(0.012 + e.down * 0.008);
      }
      if (e.type === 'dry') game.radio.say('dry', { urgent: true });
      if (e.type === 'crash') game.go('wreck', e);
      if (e.type === 'landed') this.touchdown(e, l);
    }

    /** Motor desligado: marcas no chão, nota e a próxima coisa a fazer. */
    touchdown(e, l) {
      const { game, world } = this;
      const off = Math.hypot(l.pos[0], l.pos[2]);
      const far = off > 120;
      const grade = game.mission.rate(e, far ? 0 : off, LUA.tune.hard_landing);
      const num = LUA.number;
      this.auto = false;
      world.fx.scorch(l);
      game.checkpoint = { x: l.pos[0], z: l.pos[2], yaw: l.yaw };
      game.save();
      game.radio.say('landed', { urgent: true });
      game.radio.say(grade === 'rough' ? 'rough' : 'landedReply');
      if (off > 60) game.radio.say('far', { once: true });
      const rows = [['Toque', `${num(e.down, 1)} m/s`], ['Deriva', `${num(e.slide, 1)} m/s`]];
      if (!far) rows.push(['Distância do alvo', `${num(off)} m`]);
      rows.push(['Combustível', `${num(e.fuel / LUA.tune.lander_fuel * 100)}%`]);
      game.hud.card({ title: LUA.text.landing[grade], rows, seconds: 10 });
      l.fuel = LUA.tune.lander_fuel;
    }

    /** Segundos de voo pairado que restam. */
    seconds(l) { return l.fuel * LUA.tune.exhaust_speed / (l.mass * LUA.tune.gravity); }

    shoot(dt) {
      const { game, world } = this;
      const { camera } = game;
      const { ship } = world;
      const l = ship.lander;
      const T = LUA.tune;
      const inside = this.view === 'window';
      world.showCabin = inside;
      this.near = inside ? 0.05 : 0.25;
      if (this.view === 'chase') {
        // começa olhando a Terra, baixa para mostrar onde pousar e volta ao horizonte perto do chão
        const low = sat(1 - l.altitude / 70), dawn = this.fresh && this.clock < DAWN;
        camera.tip(dt, dawn ? PITCH.dawn : M.lerp(PITCH.high, PITCH.low, low), dawn ? 0 : 0.7);
        camera.orbit(dt, V.add(l.pos, [0, 0.8 * low - 1.2, 0]), T.flight_distance * this.zoom, T.camera_fov);
      } else if (this.view === 'belly') {
        const { at, dir, up } = BELLY;
        camera.eye(dt, l.point(at), l.dir(dir), l.dir(up), 74 * Math.min(this.zoom, 1.2), l.pos);
      } else { // janela: a cabeça gira um pouco dentro da cabine
        const look = game.glance(dt), a = l.anchors.pilot;
        this.peek = [clamp(this.peek[0] - look[0], -0.3, 0.5), clamp(this.peek[1] + look[1], -0.45, 0.4)];
        camera.eye(
          dt, l.point(a.eye), l.dir(Q.rotate(Q.mul(Q.y(this.peek[0]), Q.x(this.peek[1])), a.fwd)), l.up, 68, l.pos
        );
      }
      world.marks = Math.hypot(l.pos[0], l.pos[2]) < 700
        ? [{ x: 0, z: 0, r: 14, kind: 2, color: AMBER }, { x: 0, z: 0, r: 1.1, kind: 1, color: AMBER }]
        : [];
      // sombra de mira embaixo da nave
      const h = l.altitude;
      if (!l.landed && h < 90) {
        world.marks.push({
          x: l.pos[0],
          z: l.pos[2],
          r: 4.7,
          kind: 0,
          color: [PALE[0], PALE[1], PALE[2], PALE[3] * sat((h - 1) / 6)],
        });
      }
      this.lamps = [ship.glow(), this.lamp && ship.headlight(), inside && ship.cabinLight()].filter(Boolean);
    }

    report() {
      const { game, world } = this;
      const l = world.ship.lander;
      const s = Math.sin(game.camera.yaw);
      const c = Math.cos(game.camera.yaw);
      const [vx, vy, vz] = l.vel;
      game.hud.flight({
        altitude: l.altitude,
        down: -vy,
        lateral: Math.hypot(vx, vz),
        drift: [vx * c - vz * s, -vx * s - vz * c],
        fuel: l.fuel / LUA.tune.lander_fuel,
        seconds: this.seconds(l),
        throttle: l.throttle,
        contact: l.contact || l.landed,
        mode: this.auto ? 'auto' : game.menu.settings.assist ? 'assist' : 'manual',
      });
    }

    sound() {
      const l = this.world.ship.lander;
      const down = -l.vel[1];
      const T = LUA.tune;
      const low = l.altitude < 40 && !l.landed;
      return {
        mode: 'flight',
        throttle: l.throttle,
        rcs: Math.max(...l.jets),
        alarm: low && down > T.crash_speed ? 2
          : low && down > T.hard_landing * 1.6 || !l.landed && this.seconds(l) < 30 ? 1
            : 0,
      };
    }
  }

  // ---- escada -------------------------------------------------------------------------------------------------
  class Ladder extends Mode {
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
      const { ship, astronaut } = this.world, w = astronaut.walker;
      w.pos = this.ladder.at(this.s).slice();
      w.vel = [0, 0, 0];
      w.yaw = this.ladder.yaw;
      w.yawRate = 0;
      w.grounded = true;
      w.crouch = 0;
      w.impact = 0;
      w.gait = { mode: 'idle', phase: 0, lead: 0 };
      astronaut.lookAhead();
      astronaut.animate(dt, { type: 'climb', ...ship.hold(this.ladder, this.s) });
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
  class Walk extends Mode {
    /** @param {{landed?: boolean}} o landed: acabou de descer a escada */
    enter({ landed = false }) {
      const { game, world } = this, { astronaut } = world;
      this.who = 'astronaut';
      this.first = false;
      this.zoom = 1;
      this.near = 0.1;
      this.cold = 0;
      this.warned = false;
      this.hop = 0;
      this.gaze = 0;
      this.wish = null;
      const foot = world.ship.ladder().foot;
      astronaut.walker.place(foot[0], foot[2], world.ship.yaw + Math.PI);
      world.showAstronaut = true;
      game.hud.show(true);
      game.camera.yaw = astronaut.yaw - 0.35;
      game.camera.pitch = -0.12;
      game.camera.reach = LUA.tune.camera_distance;
      if (landed) game.camera.glide(1.6); else game.camera.cut();
      if (landed) {
        game.radio.say('firstStep', { once: true });
        game.radio.say('turnAround', { once: true, when: () => !this.seesEarth() });
      }
      game.hud.hints(LUA.text.hints.walk, 22);
    }

    leave() {
      for (const a of [this.world.astronaut, this.world.robot]) a.behindEyes(false);
      this.game.look.frost = 0;
      this.game.hud.visor(false);
      this.game.hud.prompts([]);
    }

    get me() { return this.world[this.who]; }
    seesEarth() { return V.dot(this.game.camera.pose.fwd, this.world.renderer.sky.earth) > 0.9; }
    focus() { return this.me.pos; }

    update(dt) {
      const { game, world } = this;
      const { hands, camera } = game;
      const { astronaut, robot } = world;
      const g = LUA.tune.gravity;
      this.look(dt, this.first ? -1.3 : -1.15, this.first ? 1.3 : 0.85);
      this.zoom = clamp(this.zoom * (1 + hands.wheel * 0.12), 0.4, 2.6);
      this.keys();
      const me = this.me;
      const stick = hands.stick();
      const move = camera.toWorld(stick);
      const moving = Math.hypot(...stick) > 0.1;
      const slow = me === astronaut ? 1 - 0.65 * this.cold : 1;
      const turned = Math.abs(M.angle(me.yaw, camera.yaw)) > 0.9;
      const command = this.wish ? { ...STILL, face: this.wish.face } : {
        move: V.mul(move, slow),
        run: (hands.down('ShiftLeft') || hands.down('ShiftRight')) && (me === robot || this.cold < 0.5),
        jump: hands.down('Space'),
        face: this.first && (moving || turned) ? camera.yaw : undefined,
      };
      if (hands.down('Space')) {
        this.hop = 1;
      } else if (this.hop && !me.walker.grounded) {
        this.hop = 0;
        game.mission.stats.jumps++;
      }
      me.looking = {
        yaw: clamp(M.angle(me.yaw, camera.yaw), -1.1, 1.1),
        pitch: clamp(camera.pitch * 0.7 + 0.08, -0.6, 0.6),
      };

      const mine = me === astronaut
        ? astronaut.update(dt, command, g)
        : (astronaut.lookAt(robot.body.head().pos),
          astronaut.update(dt, STILL, g));
      const his = robot.live(dt, me === robot ? { command } : { target: astronaut.pos }, g);
      for (const f of [mine, his]) if (f) this.planted(f);
      if (this.wish) this.settleToPlant(dt);
      if (world.ship.bay === 1) robot.leave();
      game.fence(astronaut.pos, astronaut.walker.vel, 1);
      game.fence(robot.pos, robot.walker.vel, 1);
      const far = me.walker.speed * dt;
      game.mission.stats[me === robot ? 'robot' : 'walked'] += far;
      if (moving) camera.settle(dt, me.yaw, 1);
      this.gaze = this.seesEarth() ? this.gaze + dt : 0;
      if (this.gaze > 1.5) game.radio.say('earth', { once: true, when: () => this.seesEarth() });
      this.chill(dt);
      this.arrive();
      this.shoot(dt);
      this.prompt();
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
      if (hands.hit('KeyB')) {
        game.design = (game.design + 1) % LUA.flagDesigns.length;
        game.audio.play('ui');
        game.hud.flagChoice(LUA.flagDesigns[game.design]);
      }
      if (hands.hit('KeyF')) this.plant();
      if (hands.hit('KeyR')) this.swap();
      if (hands.hit('KeyE') && this.canBoard()) this.board();
    }

    // ---- bandeiras
    /** Pediu uma bandeira: quem está correndo ou no ar para primeiro, senão passaria direto do mastro. */
    plant() {
      const me = this.me;
      if (!me.busy && !this.wish && (me.kind === 'astronaut' || me.out)) this.wish = { left: PATIENCE };
    }

    /** Freia, vira para um lugar livre se o da frente estiver tomado e só então finca. */
    settleToPlant(dt) {
      const { game, world, wish } = this, me = this.me;
      wish.left -= dt;
      if (wish.left > 0) {
        if (!me.walker.grounded || me.walker.speed > 0.25) return;
        if (world.deny(me)) {
          wish.face = world.clearing(me);
          if (wish.face !== me.yaw) return;
        }
      }
      this.wish = null;
      const why = me.kind === 'astronaut' && this.cold > 0.4 ? 'cold' : world.deny(me);
      if (why) {
        game.hud.toast(LUA.text.deny[why], 1.8);
        game.audio.play('uiBack');
        return;
      }
      world.addFlag(me.plant(game.design, world.serial++, world.renderer.sky.sun));
      game.hud.flagChoice(LUA.flagDesigns[game.design]);
    }

    planted(flag) {
      const { game } = this;
      const [x, , z] = flag.pos;
      const r = game.mission.plant({ x, z, by: flag.by });
      const at = game.mission.siteAt(x, z);
      if (r.site) {
        flag.site = r.site.id;
        game.audio.play(r.finished ? 'missionDone' : 'siteDone');
        game.radio.say(LUA.text.sites[r.site.id].done, { urgent: true });
        game.hud.toast(
          `${LUA.text.sites[r.site.id].name}  ${game.mission.doneCount} de ${game.mission.sites.length}`, 3.4
        );
      } else {
        game.audio.play('flagSet');
        if (r.first) game.radio.say('firstFlag', { once: true });
        if (at && at.robot && !at.done) game.hud.toast(LUA.text.deny.robotSite, 2.6);
      }
      if (r.finished) {
        game.radio.say('allDone');
        game.finish();
      }
      game.save();
    }

    // ---- robô
    swap() {
      const { game, world } = this, { robot, ship, astronaut } = world;
      if (this.me.busy) return;
      this.wish = null;
      const far = V.dist(robot.pos, astronaut.pos);
      if (this.who === 'astronaut' && robot.state === 'stowed') {
        const k = ship.kennel();
        robot.stow(k.at, k.yaw);
        ship.openBay();
        game.radio.say('robotHere', { urgent: true });
        game.radio.say('robotOn', { once: true });
      }
      const go = () => {
        this.who = this.who === 'astronaut' ? 'robot' : 'astronaut';
        this.me.lookAhead();
        game.camera.yaw = robot.state === 'stowed' ? robot.home.yaw + 2.6 : this.me.yaw;
        game.camera.pitch = -0.14;
        game.hud.hints(LUA.text.hints[this.who === 'robot' ? 'robot' : 'walk'], 9);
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
      const foot = this.world.ship.ladder().foot, p = this.world.astronaut.pos;
      return this.who === 'astronaut' && Math.hypot(foot[0] - p[0], foot[2] - p[2]) < 1.9 && !this.me.busy;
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

    // ---- chegada, câmera e painel
    arrive() {
      const { game } = this, p = this.me.pos, site = game.mission.visit(p[0], p[2]);
      if (site) {
        game.hud.toast(LUA.text.sites[site.id].name, 3);
        if (!(site.robot && this.who === 'robot')) game.radio.say(LUA.text.sites[site.id].near, { once: true });
      }
      if (game.day < 0.05 && !this.me.lamp) game.radio.say('dark', { once: true });
    }

    shoot(dt) {
      const { game, world } = this;
      const { camera } = game;
      const me = this.me, other = me === world.robot ? world.astronaut : world.robot;
      const T = LUA.tune;
      const tall = me.kind === 'robot' ? 0.72 : 1.5;
      const h = me.body.head();
      me.behindEyes(this.first);
      other.behindEyes(false);
      game.hud.visor(this.first && this.who === 'astronaut');
      this.near = this.first ? 0.06 : 0.1;
      if (this.first) {
        camera.eye(
          dt, V.mad(h.pos, me.ahead, 0.06), camera.fwd, [0, 1, 0], T.camera_fov * clamp(this.zoom, 0.4, 1.25), me.pos
        );
      } else {
        // fincando: a câmera dá a volta para o corpo não tapar a bandeira
        if (me.busy && camera.idle > 0.4) camera.yaw = M.dampAngle(camera.yaw, me.yaw + PLANT_VIEW, 2.6, dt);
        camera.orbit(
          dt, V.add(me.pos, [0, tall, 0]), T.camera_distance * (me.kind === 'robot' ? 0.72 : 1) * this.zoom,
          T.camera_fov, world.ship.lander.spheres()
        );
      }
      world.marks = game.mission.sites.filter(s => !s.done && Math.hypot(s.x - me.pos[0], s.z - me.pos[2]) < 220).map(
        s => ({ x: s.x, z: s.z, r: s.r, kind: 2, color: AMBER })
      );
      this.lamps = [me, other].filter(a => a.lamp).map(a => a.beam());
      if (this.first && me.lamp) this.lamps[0].dir = camera.pose.fwd;
      if (V.dist(me.pos, world.ship.lander.pos) < 60) this.lamps.push(world.ship.headlight());
    }

    prompt() {
      const { game, world } = this, list = [], me = this.me;
      if (this.canBoard()) list.push(['E', 'Subir na nave']);
      const at = game.mission.siteAt(me.pos[0], me.pos[2]);
      if (at && !at.done && (!at.robot || me.kind === 'robot') && !me.busy) list.push(['F', 'Fincar bandeira']);
      if (at && at.robot && !at.done && me.kind === 'astronaut'
        || world.robot.state === 'stowed'
        && Math.hypot(me.pos[0] - world.ship.lander.pos[0], me.pos[2] - world.ship.lander.pos[2]) < 14
        && !game.mission.stats.robot) {
        list.push(['R', 'Mandar o Caramelo']);
      }
      game.hud.prompts(list);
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

  // ---- queda --------------------------------------------------------------------------------------------------
  class Wreck extends Mode {
    enter({ why }) {
      const { game, world } = this, { ship } = world;
      this.clock = 0;
      this.why = why;
      this.shown = false;
      game.mission.stats.crashes++;
      game.radio.clear();
      game.hud.prompts([]);
      game.hud.hideHints();
      game.audio.play('crash');
      game.camera.kick(0.09);
      world.dust.crash([
        ship.lander.pos[0], world.terrain.height(ship.lander.pos[0], ship.lander.pos[2]), ship.lander.pos[2],
      ]);
      ship.shatter(game.rng);
      world.marks = [];
      this.near = 0.25;
    }

    leave() {
      this.game.hud.card(null);
      this.game.hud.flight(null);
      this.world.ship.reset();
    }

    focus() { return this.world.ship.lander.pos; }

    update(dt) {
      const { game, world } = this, l = world.ship.lander;
      this.clock += dt;
      this.look(dt, -1.2, 0.5);
      game.camera.yaw += dt * 0.07;
      game.camera.orbit(dt, V.add(l.pos, [0, 1, 0]), LUA.tune.flight_distance * 1.1, LUA.tune.camera_fov);
      const flash = Math.exp(-this.clock * 3.2);
      this.lamps = [{ pos: V.add(l.pos, [0, 3, 0]), reach: 120, soft: 12, color: V.mul([420, 238, 112], flash) }];
      if (this.clock < 2.3 || this.shown) return;
      this.shown = true;
      game.input.playing = false;
      game.input.free();
      const again = auto => () => {
        game.audio.play('ui');
        game.retry(auto);
      };
      const actions = [['Tentar de novo', again(false)]];
      // quem já pousou recomeça do último pouso, e do chão não há descida para o piloto automático fazer
      if (!game.checkpoint) actions.push(['Deixar no piloto automático', again(true)]);
      game.hud.card({
        title: 'Era o simulador',
        text: `${LUA.text.crash[this.why]} Respire e tente de novo.`,
        actions,
      });
    }

    sound() { return { mode: 'flight' }; }
  }

  LUA.modes = { title: Title, flight: Flight, ladder: Ladder, walk: Walk, wreck: Wreck };
})();
