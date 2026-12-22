// PROTOTYPE - NOT FOR PRODUCTION
// A nave na mão de quem joga: a descida, o pouso, a decolagem e, se der errado, a queda.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { clamp, sat } = M;
  const AMBER = [1, 0.62, 0.18, 0.85], PALE = [1, 0.98, 0.92, 0.35];
  // para onde a câmera de fora olha sozinha durante a descida (rad), e por quantos segundos ela mostra a Terra
  const PITCH = { dawn: -0.02, high: -0.36, low: -0.19 }, DAWN = 5;
  const BELLY = { at: [-1.15, -1.95, 1.15], dir: V.norm([0.12, -1, -0.12]), up: [0, 0, -1] };

  // ---- voo ---------------------------------------------------------------------------------------------------
  class Flight extends LUA.Mode {
    /** @param {{fresh?: boolean, auto?: boolean}} o fresh: começa a descida do alto; senão a nave já está no chão */
    enter({ fresh = false, auto = false }) {
      const { game, world } = this, { ship } = world;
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
        const { height, distance: z } = game.rules.drop;
        ship.lander.place({ pos: [0, world.terrain.height(0, z) + height, z], vel: [0, -4, -10] });
        game.camera.yaw = 0;
        game.camera.pitch = PITCH.dawn;
        game.camera.cut();
        game.rules.opening(auto);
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
      const { ship, size } = this.world, p = ship.lander.pos;
      if (Math.hypot(p[0], p[2]) < 420) return [0, 0];
      return this.world.flattest(p[0], p[2], 70).map(v => M.wrapDelta(0, v, size));
    }

    fly(dt) {
      const { game, world } = this;
      const { ship, fx } = world;
      const l = ship.lander;
      const before = l.altitude;
      l.update(dt, this.command(dt), LUA.tune.gravity);
      fx.engine(dt, l);
      game.fence(l.pos, l.vel, 1.15);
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
      const { game, world } = this, off = Math.hypot(l.pos[0], l.pos[2]), far = off > 120;
      const grade = game.mission.rate(e, far ? 0 : off, LUA.tune.hard_landing);
      this.auto = false;
      world.fx.scorch(l);
      game.checkpoint = { x: l.pos[0], z: l.pos[2], yaw: l.yaw };
      game.radio.say('landed', { urgent: true });
      game.rules.landed({ ...e, off, far, grade });
      l.fuel = LUA.tune.lander_fuel;
    }

    /** Segundos de voo pairado que restam. */
    seconds(l) { return l.fuel * LUA.tune.exhaust_speed / (l.mass * LUA.tune.gravity); }

    shoot(dt) {
      const { game, world } = this, { camera } = game, { ship } = world, l = ship.lander, T = LUA.tune;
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
      world.marks = game.rules.marks(l.pos);
      if (Math.hypot(l.pos[0], l.pos[2]) < 700) {
        world.marks.push({ x: 0, z: 0, r: 14, kind: 2, color: AMBER }, { x: 0, z: 0, r: 1.1, kind: 1, color: AMBER });
      }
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

  // ---- queda --------------------------------------------------------------------------------------------------
  class Wreck extends LUA.Mode {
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
      game.hud.card({ ...game.rules.wreck(this.why), actions });
    }

    sound() { return { mode: 'flight' }; }
  }

  Object.assign(LUA.modes, { flight: Flight, wreck: Wreck });
})();
