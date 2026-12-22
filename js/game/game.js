// PROTOTYPE - NOT FOR PRODUCTION
// O jogo: guarda a missão, troca de modo, pausa, fotografa, grava a partida e monta a cena de cada quadro.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp, damp, lerp, smooth } = M;

  const FADE = { out: 0.32, back: 0.45 };                  // s para escurecer e para voltar
  const SUN = { power: 13 }, FILL = [0.012, 0.015, 0.021]; // luz do Sol e o pouco que vem do céu e da Terra
  const DARK_EXPOSURE = 2.7, DAY_EXPOSURE = 0.92;          // o olho se acostuma com a sombra das crateras
  const GLARE = 0.16; // de costas para o Sol o chão devolve mais luz: a exposição fecha esta fração, e abre contra ele
  const SHIP_SIZE = 2.4; // m: raio que tapa uma etiqueta
  const MARKER = { curupira: 8, jaci: 5, saci: 5, sonda: 4, boitata: 5 }; // altura da etiqueta de cada local (m)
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
      this.hud.card(null);
      this.radio.clear();
      this.input.playing = false;
      this.input.free();
      this.world.reset();
      this.go('title');
      const saved = LUA.store.read('mission', null), button = document.getElementById('resume-save');
      button.hidden = !saved;
      if (saved) button.textContent = `Continuar com ${saved.done.length} de ${CONFIG.sites.length}`;
      this.menu.trail = [];
      this.menu.show('title');
    }

    /**
     * Começa a jogar.
     * @param {{landed?: boolean, saved?: boolean, auto?: boolean}} [o] landed: já com a nave no chão · saved:
     * retoma a partida gravada · auto: piloto automático na descida
     */
    begin({ landed = false, saved = false, auto = false } = {}) {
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
        this.checkpoint = null;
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

    /** Todos os locais com bandeira: mostra os números e deixa a pessoa passear. */
    finish() {
      const s = this.mission.stats, num = LUA.number;
      this.hud.card({
        title: 'Missão cumprida',
        text: 'As cinco bandeiras vão ficar aí por milhões de anos.',
        seconds: 24,
        rows: [
          ['Tempo', LUA.clockText(s.time)], ['A pé', `${num(s.walked)} m`], ['Com o Caramelo', `${num(s.robot)} m`],
          ['Pulos', num(s.jumps)], ['Bandeiras', num(s.flags)],
          ['Pouso mais macio', s.softest === null ? 'nenhum' : `${num(s.softest, 1)} m/s`],
        ],
      });
    }

    save() {
      const flags = this.world.flags.filter(f => !f.fall).map(f => ({
        x: f.pos[0],
        z: f.pos[2],
        yaw: f.yaw,
        design: f.design,
        by: f.by,
        site: f.site,
      }));
      LUA.store.write('mission', { ...this.mission.save(), flags, ship: this.checkpoint, design: this.design });
    }

    // ---- pausa e foto -------------------------------------------------------------------------------------
    pause(on) {
      if (on === this.paused || this.modeName === 'title') return;
      this.paused = on;
      this.audio.pause(on);
      this.input.playing = !on;
      this.input.release();
      if (on) {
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
      if (this.modeName !== 'title') this.mission.stats.time += dt;
      mode.update(dt);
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

    /** A nave está na frente do ponto p? Vale para a etiqueta não aparecer desenhada no casco. */
    behindShip(p) {
      const { eye } = this.camera.pose, ship = this.world.ship.lander.pos;
      const way = V.sub(p, eye), far = V.len(way), dir = V.mul(way, 1 / far), to = V.sub(ship, eye);
      const along = V.dot(to, dir);
      return along > 0 && along < far && V.len(V.mad(to, dir, -along)) < SHIP_SIZE;
    }

    /** Bússola, etiquetas e lista de locais. */
    report() {
      const { hud, world, mission, camera } = this;
      if (this.modeName === 'title' || hud.off) return;
      const me = this.mode.focus();
      const aim = p => ({
        angle: Math.atan2(-(p[0] - me[0]), -(p[2] - me[2])),
        distance: Math.hypot(p[0] - me[0], p[2] - me[2]),
      });
      const walking = this.modeName === 'walk';
      const flying = this.modeName === 'flight';
      const items = [];
      for (const s of mission.sites) {
        items.push({ ...aim([s.x, 0, s.z]), name: LUA.text.sites[s.id].name, kind: s.done ? 'done' : 'site' });
      }
      if (!flying) {
        items.push({ ...aim(world.ship.lander.pos), name: 'Jaci', kind: 'ship' });
      } else if (!this.checkpoint) items.push({ ...aim([0, 0, 0]), name: 'Zona de pouso', kind: 'ship' });
      if (walking && world.robot.out) {
        const other = this.mode.who === 'robot' ? world.astronaut : world.robot;
        items.push({ ...aim(other.pos), name: this.mode.who === 'robot' ? 'Astronauta' : 'Caramelo', kind: 'robot' });
      }
      const aspect = innerWidth / innerHeight;
      const labels = [];
      const label = (p, name, near) => {
        const far = Math.hypot(p[0] - me[0], p[2] - me[2]);
        const at = far > near ? camera.project(p, aspect) : null;
        const beside = at && at[0] > 0.03 && at[0] < 0.97 && at[1] > 0.12 && at[1] < 0.9;
        // no canto de cima fica a lista de locais
        if (!beside || at[0] < 0.17 && at[1] < 0.24 || this.behindShip(p)) return;
        labels.push({ at, text: `${name}  ${LUA.number(far)} m` });
        const twin = items.find(it => it.name === name);
        if (twin) twin.quiet = true;
      };
      if (flying && !this.checkpoint) {
        label([0, world.terrain.height(0, 0) + 1, 0], 'Zona de pouso', 25);
      } else if (walking || flying) {
        for (const s of mission.sites) {
          if (!s.done) {
            label([s.x, world.terrain.height(s.x, s.z) + MARKER[s.id], s.z], LUA.text.sites[s.id].name, s.r + 6);
          }
        }
      }
      hud.markers(labels);
      const { fwd } = camera.pose; // olhando para baixo a direção não diz o rumo: vale o giro da câmera
      hud.compass(Math.abs(fwd[1]) > 0.9 ? camera.yaw : Math.atan2(-fwd[0], -fwd[2]), items);
      hud.checklist(mission.sites);
    }

    draw() {
      const { world, mode, photo } = this, rig = photo ? photo.rig : this.camera;
      const toSun = V.dot(rig.pose.fwd, world.renderer.sky.sun);
      const exposure = lerp(DARK_EXPOSURE, DAY_EXPOSURE, smooth(0, 0.45, this.day)) * (1 + GLARE * toSun);
      world.renderer.draw({
        time: this.time,
        camera: rig.view(photo ? 0.1 : mode.near),
        focus: mode.focus(),
        sun: SUN,
        fill: FILL,
        objects: world.objects(),
        lamps: mode.lamps,
        marks: photo ? [] : world.marks,
        flags: world.flags,
        jets: world.ship.flames(),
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
