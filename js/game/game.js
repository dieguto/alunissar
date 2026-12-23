// PROTOTYPE - NOT FOR PRODUCTION
// O jogo: guarda a partida, troca de modo, pausa, fotografa e monta a cena de cada quadro. O que vale em cada tipo de
// partida mora em `rules` (Solo ou Contest).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp, damp, lerp, smooth } = M;

  const FADE = { out: 0.32, back: 0.45 };                  // s para escurecer e para voltar
  const SUN = 13, WHITE = [1, 1, 1], FILL = [0.012, 0.015, 0.021]; // luz do Sol e o pouco que vem do céu e da Terra
  // no eclipse sobra a luz que o ar em volta da Terra desvia para cá: só o vermelho atravessa tanto ar. E, sem o Sol,
  // aparecem mais estrelas
  const EMBER = { color: [1, 0.24, 0.075], fill: [0.011, 0.0035, 0.0018], stars: 2.4 };
  const DARK_EXPOSURE = 2.7, DAY_EXPOSURE = 0.92;          // o olho se acostuma com a sombra das crateras
  const GLARE = 0.16; // de costas para o Sol o chão devolve mais luz: a exposição fecha esta fração, e abre contra ele
  const SHIP_SIZE = 2.4; // m: raio que tapa uma etiqueta
  /** Mãos fora do controle: o modo continua vivo, mas ninguém manda. */
  const NOBODY = {
    down: () => false,
    hit: () => false,
    axis: () => 0,
    stick: () => [0, 0],
    look: () => [0, 0],
    wheel: 0,
  };

  class Game {
    /** @param {{world: LUA.World, input: LUA.Input, audio: LUA.Audio, hud: LUA.Hud, menu: LUA.Menu}} o */
    constructor({ world, input, audio, hud, menu }) {
      Object.assign(this, { world, input, audio, hud, menu });
      this.camera = new LUA.CameraRig({ terrain: world.terrain });
      this.radio = new LUA.Radio({ hud, audio });
      this.rng = new M.Rng(CONFIG.seed + 1);
      this.modes = Object.fromEntries(Object.entries(LUA.modes).map(([name, Mode]) => [name, new Mode(this)]));
      this.mission = new LUA.Mission(CONFIG.sites);
      this.rules = new LUA.Solo({ game: this });
      this.last = {};
      this.time = 0;
      this.day = 1;
      this.design = 0;
      this.paused = false;
      this.photo = null;
      this.fading = null;
      this.fenceTold = 0;
      this.look = { frost: 0 };
      this.checkpoint = null;
      this.shots = 0;
      this.shotPending = false;
      input.onPause = () => this.pause(true);
      input.onKey = e => { if (e.code === 'Escape') this.escape(); };
      this.home();
    }

    get hands() { return this.fading || !this.input.playing ? NOBODY : this.input; }

    /** Quanto olhar neste quadro, [direita, cima] em radianos, com a sensibilidade e o eixo escolhidos nas opções. */
    glance(dt, hands = this.hands) {
      const [x, y] = hands.look(dt), { mouse, invert } = this.menu.settings;
      return [x * mouse, y * mouse * (invert ? 1 : -1)];
    }

    // ---- começo, fim e troca de modo ----------------------------------------------------------------------
    go(name, options = {}) {
      if (this.mode) this.mode.leave();
      this.modeName = name;
      this.mode = this.modes[name];
      this.mode.lamps = [];
      this.mode.flares = [];
      this.input.scheme = name === 'walk' ? 'walk' : 'flight';
      this.hud.el.hud.dataset.mode = name;
      this.mode.enter(options);
    }

    /** Escurece, faz a troca no escuro e clareia. */
    fadeTo(change) { if (!this.fading) this.fading = { t: 0, change }; }

    /** Tela de título. */
    home() {
      this.paused = false;
      this.photo = null;
      this.fading = null;
      this.hud.fade(0);
      this.hud.mute(false);
      this.hud.show(false);
      this.hud.clear();
      this.radio.clear();
      this.input.playing = false;
      this.input.free();
      this.world.reset();
      this.rules = new LUA.Solo({ game: this });
      this.go('title');
      this.menu.trail = [];
      this.menu.showChoices();
      this.menu.show('title');
    }

    /**
     * Começa a jogar.
     * @param {{landed?: boolean, saved?: boolean, auto?: boolean, nations?: number, level?: string}} [o] landed: já com a
     * nave no chão · saved: retoma o passeio gravado · auto: piloto automático na descida · nations: quantas disputam; 1 é
     * sozinho · level: id de CONFIG.levels
     */
    begin({ landed = false, saved = false, auto = false, nations = 1, level } = {}) {
      this.last = { landed, nations, level };
      this.menu.close();
      this.audio.start();
      this.paused = false;
      this.input.release();
      this.input.playing = true;
      this.input.capture();
      this.fadeTo(() => {
        const data = saved ? LUA.store.read('mission', null) : null;
        this.radio.clear();
        this.radio.said.clear();
        this.mission = new LUA.Mission(CONFIG.sites);
        this.world.reset();
        this.hud.clear();
        this.checkpoint = null;
        this.shuffle();
        this.rules = nations > 1 ? new LUA.Contest({ game: this, nations, level, landed }) : new LUA.Solo({ game: this });
        if (data) {
          this.mission.load(data);
          this.design = data.design || 0;
        }
        if (!data && !landed) {
          this.go('flight', { fresh: true, auto });
          return;
        }
        const at = data && data.ship || { x: 0, z: 0, yaw: 0 };
        this.park(at);
        if (data) for (const f of data.flags) this.world.raise(f);
        this.go('walk', {});
      });
    }

    /** Outra partida igual à última. */
    again() { this.begin(this.last); }

    /** Cada partida tem o seu sorteio, e a mesma semente dá sempre a mesma sequência de partidas. */
    shuffle() {
      const played = LUA.store.read('played', 0);
      LUA.store.write('played', played + 1);
      this.rng = new M.Rng(CONFIG.seed + 1 + played);
    }

    /** Nave pousada e de porta aberta num ponto. */
    park({ x, z, yaw }) {
      const { ship, fx } = this.world;
      this.leaveMode();
      ship.reset();
      ship.lander.settle(x, z, yaw);
      ship.hatch = ship.want.hatch = 1;
      fx.scorch(ship.lander);
      this.checkpoint = { x, z, yaw };
    }

    leaveMode() {
      if (this.mode) this.mode.leave();
      this.mode = null;
    }

    /** Depois da queda: volta à descida, ou ao último lugar em que a nave pousou inteira. */
    retry(auto) {
      this.input.playing = true;
      this.input.release();
      this.input.capture();
      this.fadeTo(() => {
        this.hud.card(null);
        if (!this.checkpoint) {
          this.go('flight', { fresh: true, auto });
          return;
        }
        this.park(this.checkpoint);
        this.world.ship.hatch = 0;
        this.go('flight', {});
      });
    }

    // ---- pausa e foto -------------------------------------------------------------------------------------
    pause(on) {
      if (on === this.paused || this.modeName === 'title') return;
      this.paused = on;
      this.audio.pause(on);
      this.input.playing = !on;
      this.input.release();
      if (on) {
        this.mode.rest();
        this.input.free();
        this.menu.trail = [];
        this.menu.show('pause');
      } else {
        this.menu.close();
        this.input.capture();
      }
    }

    escape() {
      if (this.menu.visible) {
        if (!this.menu.back() && this.paused) this.pause(false);
      } else if (this.photo) {
        this.closePhoto();
      } else if (this.input.playing) this.pause(true);
    }

    openPhoto() {
      const rig = new LUA.CameraRig({ terrain: this.world.terrain });
      const { eye, fwd } = this.camera.pose;
      const at = V.add(this.mode.focus(), [0, 1, 0]);
      rig.yaw = Math.atan2(-fwd[0], -fwd[2]);
      rig.pitch = Math.asin(clamp(fwd[1], -1, 1));
      rig.reach = clamp(V.dist(eye, at), 2, 40);
      this.photo = { rig, at, from: at.slice(), reach: rig.reach, zoom: 1 };
      rig.orbit(1 / 60, at, rig.reach, LUA.tune.camera_fov);
      this.hud.mute(true);
      this.hud.radio(null);
      this.hud.visor(false);
      this.hud.photo(LUA.text.hints.photo);
      this.audio.pause(true);
    }

    closePhoto() {
      this.photo = null;
      this.hud.mute(false);
      this.hud.photo(null);
      this.audio.pause(false);
    }

    /** O mundo fica parado, até a poeira no ar, e só a câmera anda. */
    updatePhoto(dt) {
      const p = this.photo;
      const { rig } = p;
      const hands = this.input;
      const step = rig.toWorld(hands.stick());
      const pace = dt * p.reach * 0.8;
      rig.turn(dt, this.glance(dt, hands).map(a => a * p.zoom), [-1.45, 1.4]);
      p.at = V.add(p.at, [step[0] * pace, hands.axis('KeyQ', 'KeyE') * pace, step[1] * pace]);
      p.at = V.add(p.from, V.limit(V.sub(p.at, p.from), 30));
      p.zoom = clamp(p.zoom * (1 + hands.wheel * 0.1), 0.12, 1.5);
      rig.zoom = p.zoom;
      rig.orbit(dt, p.at, p.reach, LUA.tune.camera_fov);
      if (hands.hit('Enter') || hands.hit('Space')) {
        this.shotPending = true;
        this.audio.pause(false);
        this.audio.play('shutter');
      }
      if (hands.hit('KeyP')) this.closePhoto();
    }

    /** Grava o quadro que acabou de ser desenhado. */
    savePhoto() {
      this.shotPending = false;
      this.world.renderer.canvas.toBlob(blob => {
        if (!blob) return;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `alunissar-${String(++this.shots).padStart(2, '0')}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      }, 'image/png');
    }

    // ---- quadro a quadro ----------------------------------------------------------------------------------
    /** Ninguém passa do alcance do rádio. */
    fence(pos, vel, slack) {
      const far = Math.hypot(pos[0], pos[2]), most = LUA.tune.fence_radius * slack;
      if (far <= most) return;
      const nx = pos[0] / far, nz = pos[2] / far, out = vel[0] * nx + vel[2] * nz;
      pos[0] = nx * most;
      pos[2] = nz * most;
      if (out > 0) {
        vel[0] -= nx * out;
        vel[2] -= nz * out;
      }
      if (this.time - this.fenceTold > 25) {
        this.fenceTold = this.time;
        this.radio.say('fence', { urgent: true });
      }
    }

    update(dt) {
      const { input, hud, world, mode } = this;
      input.poll();
      if (!input.playing) {
        if (this.menu.visible || !hud.el.card.hidden) this.menu.pad(input);
      }
      if (this.paused) {
        input.endFrame();
        return;
      }
      if (input.hit('KeyM')) this.menu.change('muted', !this.menu.settings.muted);
      if (this.photo) {
        this.updatePhoto(dt);
        input.endFrame();
        return;
      }
      if (input.hit('KeyP') && !this.fading && this.modeName !== 'title') {
        this.openPhoto();
        input.endFrame();
        return;
      }
      if (input.hit('KeyH')) hud.mute(!hud.off);

      this.time += dt;
      mode.update(dt);
      if (this.modeName !== 'title') {
        this.mission.stats.time += dt;
        this.rules.update(dt);
      }
      world.update(dt, this.time, this.mode.focus());
      this.radio.update(dt);
      hud.update(dt);
      world.fx.ear = this.mode.focus();
      const alone = world.ship.lander.altitude > 30 && this.modeName === 'flight';
      this.day = damp(this.day, alone ? 1 : world.daylight(this.mode.focus()), 1.6, dt);
      this.audio.update(dt, this.mode.sound ? this.mode.sound() : { mode: 'title' });
      this.report();
      this.fade(dt);
      input.endFrame();
    }

    fade(dt) {
      const f = this.fading;
      if (!f) return;
      const before = f.t;
      f.t += dt;
      if (before < FADE.out && f.t >= FADE.out) {
        f.change();
        f.t = FADE.out;
      }
      this.hud.fade(f.t < FADE.out ? f.t / FADE.out : 1 - (f.t - FADE.out) / FADE.back);
      if (f.t >= FADE.out + FADE.back) {
        this.fading = null;
        this.hud.fade(0);
      }
    }

    /**
     * A luz e o céu deste quadro: os de sempre ou, no eclipse, o que a Terra deixa passar.
     * @returns {{sun: object, fill: number[], earth?: number[], stars: number, eye: number}} eye: vezes a exposição, porque
     * o olho se abre no escuro
     */
    sunshine() {
      const { eclipse } = this.rules;
      if (!eclipse) return { sun: { power: SUN, color: WHITE, seen: 1 }, fill: FILL, stars: 1, eye: 1 };
      const { light, earth } = eclipse, T = LUA.tune, ember = T.eclipse_glow * (1 - light), all = light + ember;
      return {
        sun: { power: SUN * all, color: V.lerp(WHITE, EMBER.color, ember / all), seen: light },
        fill: V.lerp(EMBER.fill, FILL, light), earth, stars: lerp(EMBER.stars, 1, light), eye: lerp(T.eclipse_eye, 1, light),
      };
    }

    /** A Terra está no meio da tela? */
    seesEarth() { return V.dot(this.camera.pose.fwd, this.world.renderer.sky.earth) > 0.9; }

    /** Alguma nave está na frente do ponto p? Vale para a etiqueta não aparecer desenhada no casco. */
    behindShip(p) {
      const { eye } = this.camera.pose, way = V.sub(p, eye), far = V.len(way), dir = V.mul(way, 1 / far);
      return this.world.ships.some(({ lander }) => {
        const to = V.sub(lander.pos, eye), along = V.dot(to, dir);
        return along > 0 && along < far && V.len(V.mad(to, dir, -along)) < SHIP_SIZE;
      });
    }

    /** O que serve de referência em qualquer partida: a zona de pouso, a nave e o companheiro. */
    landmarks() {
      const { world, modeName, mode } = this, { robot, astronaut, ship, terrain } = world, list = [];
      if (modeName !== 'flight') {
        list.push({ at: ship.lander.pos, name: LUA.text.ship, kind: 'ship', edge: this.rules.calm }); // na partida ninguém volta a ela
      } else if (!this.checkpoint) {
        list.push({ at: [0, terrain.height(0, 0), 0], name: LUA.text.zone, kind: 'ship', label: { lift: 1, near: 25 } });
      }
      if (modeName !== 'walk' || !robot.out) return list;
      const dog = mode.who === 'robot';
      list.push({ at: (dog ? astronaut : robot).pos, name: dog ? LUA.text.astronaut : LUA.text.dog[this.rules.duty], kind: 'robot' });
      return list;
    }

    /** Bússola, etiquetas e placar. */
    report() {
      const { hud, camera, rules } = this;
      if (this.modeName === 'title' || hud.off) return;
      const me = this.mode.focus(), aspect = innerWidth / innerHeight, labels = [];
      const items = [...rules.signs(), ...this.landmarks()].map(({ at, label, ...sign }) => {
        const dx = at[0] - me[0], dz = at[2] - me[2], distance = Math.hypot(dx, dz);
        const item = { ...sign, angle: Math.atan2(-dx, -dz), distance };
        if (!label || distance <= label.near) return item;
        const top = [at[0], at[1] + label.lift, at[2]], on = camera.project(top, aspect);
        const beside = on && on[0] > 0.03 && on[0] < 0.97 && on[1] > 0.12 && on[1] < 0.9;
        // no canto de cima ficam os locais ou o placar
        if (!beside || on[0] < 0.17 && on[1] < 0.24 || this.behindShip(top)) return item;
        labels.push({ ...label, at: on, text: sign.name, distance, color: sign.color, item });
        return item;
      });
      for (const l of hud.markers(labels)) l.item.quiet = true;
      const { fwd } = camera.pose; // olhando para baixo a direção não diz o rumo: vale o giro da câmera
      hud.compass(Math.abs(fwd[1]) > 0.9 ? camera.yaw : Math.atan2(-fwd[0], -fwd[2]), items);
      rules.board(hud);
    }

    draw() {
      const { world, mode, photo } = this, rig = photo ? photo.rig : this.camera;
      const toSun = V.dot(rig.pose.fwd, world.renderer.sky.sun);
      const { eye, ...light } = this.sunshine();
      const exposure = lerp(DARK_EXPOSURE, DAY_EXPOSURE, smooth(0, 0.45, this.day)) * (1 + GLARE * toSun * light.sun.seen) * eye;
      world.renderer.draw({
        ...light,
        time: this.time,
        camera: rig.view(photo ? 0.1 : mode.near),
        focus: mode.focus(),
        objects: world.objects(photo ? null : mode.sight),
        lamps: mode.lamps,
        flares: mode.flares,
        marks: photo ? [] : world.marks,
        flags: world.flags,
        jets: world.flames(),
        look: {
          exposure,
          frost: photo ? 0 : this.look.frost,
          cross: photo ? 0.55 : 0,
        },
      });
      if (this.shotPending) this.savePhoto();
    }
  }

  LUA.Game = Game;
})();
