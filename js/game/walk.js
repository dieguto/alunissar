// PROTOTYPE - NOT FOR PRODUCTION
// A pé na Lua: a escada da nave, e a caminhada no corpo do astronauta ou do Caramelo. No jipe continua sendo o mesmo modo:
// o direcional vira pedais e volante.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp } = M;
  const EYES = { up: 1.5, lying: 0.6, dog: 0.72 }; // m: altura que a câmera de fora mira em cada situação
  const PLANT_VIEW = 0.75; // rad: a câmera vai para o lado do gesto de fincar
  const HULLS = 30;        // m: naves até onde a câmera desvia
  const RISE = { ...LUA.still, move: [0, -1] }; // querer andar é o que faz levantar
  const AIM = ['KeyZ', 'Mouse2'];  // teclas de arremessar
  const LAMPS = 3;                 // lanternas que a cena aceita
  const GUARD = ['KeyG', 'KeyT'];  // de mandar o Caramelo guardar a base: T é a direita do direcional no controle
  // dirigindo. drag: freio de quem tira o pé, de 0 a 1 · up: m do chão ao ponto que a câmera segue · turn e idle: 1/s e s sem
  // mouse até ela voltar para trás do jipe · slide: quanto ela segue o rumo em vez do nariz numa derrapagem · pitch: rad ·
  // wide: graus a mais de visão na velocidade máxima · glide: s para a câmera passar de um plano a outro
  const DRIVE = { drag: 0.22, up: 1.35, turn: 2.4, idle: 0.6, slide: 0.55, pitch: -0.17, wide: 8, glide: 0.8 };
  const LOOK_UP = { off: 0.25, most: 0.45 }; // rad: quanto a bandeira no ar fica acima do meio da tela, e até onde o olhar sobe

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
        ? LUA.tune.climb_hurry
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
        gaze: 0, chore: null, held: false, thrown: null, back: LUA.tune.camera_distance, heading: 0,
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
    /** O jipe, se sou eu quem está no banco. */
    get jeep() { return this.me.ride ? this.me.ride.jeep : null; }
    focus() { return this.me.pos; }
    rest() { if (this.me.aiming) this.me.quit(); }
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
      const command = this.toil(dt, moving) || (this.jeep ? this.pedals(stick) : this.steer(stick, moving));
      me.looking = {
        yaw: clamp(M.angle(me.yaw, camera.yaw), -1.1, 1.1),
        pitch: clamp(camera.pitch * 0.7 + 0.08, -0.6, 0.6),
      };
      if (me === robot) astronaut.lookAt(robot.body.head().pos);
      // quem ficou sozinho no chão se levanta sem que ninguém peça
      const mine = astronaut.update(dt, me === astronaut ? command : astronaut.lying ? RISE : LUA.still, g);
      const his = robot.live(dt, me === robot ? { command } : game.rules.heel(dt, astronaut), g);
      for (const flag of [mine, his]) if (flag) game.rules.planted(flag);
      this.stunts();
      if (world.ship.bay === 1) robot.leave();
      if (astronaut.ride) game.fence(astronaut.ride.jeep.rover.com, astronaut.ride.jeep.rover.vel, 1);
      else game.fence(astronaut.pos, astronaut.walker.vel, 1);
      game.fence(robot.pos, robot.walker.vel, 1);
      if (!me.ride) game.mission.stats[me === robot ? 'robot' : 'walked'] += me.walker.speed * dt;
      if (this.jeep) this.chase(dt);
      else if (moving && !me.aiming) camera.settle(dt, me.yaw, 1);
      this.follow(dt);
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

    /** No jipe: frente e ré no acelerador, lados no volante, e o pulo vira freio de mão. */
    pedals([right, ahead]) {
      // na diagonal o direcional divide o pedido entre os dois eixos; aqui são dois controles, e cada um vale inteiro
      const most = Math.max(Math.abs(right), Math.abs(ahead)), whole = most > 1e-3 ? Math.hypot(right, ahead) / most : 1;
      const hand = this.game.hands.down('Space'), gas = clamp(ahead * whole, -1, 1);
      return { ...LUA.still, wheel: { gas, steer: clamp(right * whole, -1, 1), brake: gas || hand ? 0 : DRIVE.drag, hand } };
    }

    /**
     * A câmera de quem dirige: sem mouse, volta para trás do jipe, um pouco para o lado para onde ele escorrega. Pelo visor o
     * olhar gira junto com o banco.
     */
    chase(dt) {
      const { game: { camera }, jeep: { rover } } = this, { yaw } = rover;
      if (this.first) camera.yaw += M.angle(this.heading, yaw);
      else {
        camera.settle(dt, yaw - rover.drift * DRIVE.slide, DRIVE.turn, DRIVE.idle);
        camera.tip(dt, DRIVE.pitch, 1.2, DRIVE.idle);
      }
      this.heading = yaw;
      for (const { speed } of rover.hits) camera.kick(Math.min(0.012 * speed, 0.07));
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
      if (hands.hit('KeyX') || hands.hit('Mouse0')) this.push();
      this.lob();
      if (hands.hit('KeyR')) this.swap();
      if (GUARD.some(key => hands.hit(key))) this.station();
      if (hands.hit('KeyE')) this.climb();
    }

    /**
     * Empurra quem estiver mais perto no rumo do direcional ou, parado, no rumo da câmera. Uma bandeira arrancada pela
     * metade fica para depois.
     */
    push() {
      const { me, game } = this, { hands, camera } = game, stick = hands.stick();
      if (me.kind === 'robot') return;
      const [x, z] = camera.toWorld(Math.hypot(...stick) > 0.1 ? stick : [0, 1]), dir = V.norm([x, 0, z]);
      me.quit();
      this.chore = null;
      me.push(LUA.push.pick(me, dir, game.rules.targets()), Math.atan2(-dir[0], -dir[2]));
    }

    /**
     * Arremesso: segurar tira a bandeira das costas e mira para onde a câmera olha, com a força crescendo; soltar joga.
     * Um empurrão no meio desiste.
     */
    lob() {
      const { me, game: { hands, camera } } = this;
      if (me.kind === 'robot') return;
      if (me.ride && AIM.some(key => hands.hit(key))) this.refuse('seated');
      if (AIM.some(key => hands.hit(key)) && !this.chore) me.aim();
      if (!me.aiming) return;
      me.point(camera.yaw);
      if (!AIM.some(key => hands.down(key))) me.hurl();
    }

    /**
     * A bandeira que acabei de jogar sobe até sair pelo alto da tela: se o mouse está quieto, o olhar vai atrás dela e
     * desce com ela.
     */
    follow(dt) {
      if (!this.thrown) return;
      const { camera } = this.game, { flag, pitch } = this.thrown, [x, y, z] = V.sub(flag.pos, camera.pose.eye);
      if (!flag.flight) this.thrown = null;
      else camera.tip(dt, clamp(Math.atan2(y, Math.hypot(x, z)) - LOOK_UP.off, pitch, LOOK_UP.most), 3, 0.3);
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
      if (this.me.ride) this.refuse('seated');
      else if (!this.chore && !this.me.busy) this.begin(this.game.rules.job(this.me));
    }

    /** Tecla E: subir na nave ou, na partida, no jipe. */
    climb() {
      if (this.canBoard()) this.board();
      else if (!this.chore) this.begin(this.game.rules.ride(this.me));
    }

    /** @param {{chore: object}|{why: string}|null} job um serviço, ou por que não dá */
    begin(job) {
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
          if (e.why === 'jeep' && !this.first) game.camera.glide(0.45);
          if (robot.out && V.dist(robot.pos, world.astronaut.pos) < 30) robot.bark();
        } else if (e.type === 'aboard' || e.type === 'ashore') this.shift(e.type === 'aboard');
        else if (e.type === 'tossed') this.thrown = { flag: e.flag, pitch: Math.min(game.camera.pitch, LOOK_UP.most) };
        game.rules.happened(e);
      }
    }

    /** Subi no jipe, ou desci dele: a câmera passa de um plano a outro e as teclas mudam. */
    shift(aboard) {
      const { game, world: { astronaut } } = this;
      if (this.who !== 'astronaut') return;
      if (!this.first) game.camera.glide(DRIVE.glide);
      if (aboard) this.heading = astronaut.ride.jeep.rover.yaw;
      game.hud.hints(aboard ? game.rules.hints.driver : [], aboard ? 9 : 0);
    }

    arrive(dt) {
      const { game } = this, { radio, rules } = game;
      rules.visit(this.me);
      if (game.day < 0.05 && !this.me.lamp) radio.say('dark', { once: true });
      this.gaze = game.seesEarth() ? this.gaze + dt : 0;
      if (rules.calm && this.gaze > 1.5) radio.say('earth', { once: true, when: () => game.seesEarth() });
    }

    // ---- robô
    /** Abre o porão e chama o Caramelo, se ele ainda está lá. */
    wake() {
      const { game, world: { robot, ship } } = this;
      if (robot.state !== 'stowed') return;
      const k = ship.kennel();
      robot.stow(k.at, k.yaw);
      ship.openBay();
      game.radio.say('robotHere', { urgent: true });
    }

    /** Tecla G: o Caramelo vai guardar a base, ou volta. Quem estava no comando dele volta ao astronauta. */
    station() {
      const why = this.game.rules.station();
      if (why) {
        this.refuse(why);
        return;
      }
      this.wake();
      if (this.who === 'robot') this.swap();
    }

    swap() {
      const { game, world } = this, { robot, astronaut } = world;
      if (this.me.busy && !this.me.ride) return; // o jipe fica parado, com o freio puxado
      this.chore = null;
      const far = V.dist(robot.pos, astronaut.pos);
      if (this.who === 'astronaut' && robot.state === 'stowed') {
        this.wake();
        game.radio.say(game.rules.calm ? 'robotOn' : 'robotRace', { once: true });
      }
      const go = () => {
        this.who = this.who === 'astronaut' ? 'robot' : 'astronaut';
        this.me.lookAhead();
        this.heading = this.me.yaw; // de volta ao banco, o olhar parte de onde o jipe aponta agora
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
        const { jeep } = this, at = jeep ? V.add(jeep.pos, [0, DRIVE.up, 0]) : V.add(me.pos, [0, this.tall, 0]);
        this.back = M.damp(this.back, jeep ? T.jeep_distance : T.camera_distance * (me.kind === 'robot' ? 0.72 : 1), 2.5, dt);
        camera.orbit(
          dt, at, this.back * this.zoom, T.camera_fov + (jeep ? DRIVE.wide * M.sat(jeep.speed / T.jeep_top) : 0),
          world.hulls(me.pos[0], me.pos[2], HULLS)
        );
      }
      world.marks = game.rules.marks(me.pos);
      this.shine();
    }

    /**
     * Faróis: todos têm clarão, mas só três iluminam o chão, e são os mais perto. Cada um se apaga conforme o quarto o
     * alcança: na hora da troca os dois estão apagados, e ela não pisca.
     */
    shine() {
      const { game: { camera }, world: { ship }, world, me } = this, far = ({ pos }) => V.dist(pos, me.pos);
      const lit = world.lit(me.pos), beams = lit.map(who => who.beam());
      this.flares = beams.filter((_, i) => !this.first || lit[i] !== me);
      if (this.first && me.lamp && !me.ride) beams[lit.indexOf(me)].dir = camera.pose.fwd;
      if (far(ship.lander) < 60) beams.push(ship.headlight());
      beams.sort((a, b) => far(a) - far(b));
      const next = beams[LAMPS] ? far(beams[LAMPS]) : Infinity;
      this.lamps = beams.slice(0, LAMPS).map(b => ({ ...b, color: V.mul(b.color, M.smooth(0, 9, next - far(b))) }));
    }

    prompt() {
      const { hud, rules } = this.game, me = this.me;
      if (me.lying) hud.prompts([['Espaço', 'Levantar']]);
      else hud.prompts([...(this.canBoard() ? [['E', 'Subir na nave']] : []), ...(this.chore ? [] : rules.prompts(me))]);
    }

    sound() {
      const { robot, astronaut, jeep, fx } = this.world;
      return {
        mode: this.who === 'robot' ? 'robot' : 'walk',
        effort: astronaut.effort,
        cold: this.who === 'astronaut' ? this.cold : 0,
        robotSpeed: robot.walker.speed,
        near: robot.state === 'stowed' ? 0 : fx.loud(robot.pos),
        // de dentro ele treme no traje inteiro; de fora, só o que vem pelo chão
        jeep: jeep.out && jeep.driver ? { speed: jeep.speed, gas: jeep.order.gas, near: this.jeep ? 1 : 0.45 * fx.loud(jeep.pos) } : null,
      };
    }
  }

  Object.assign(LUA.modes, { ladder: Ladder, walk: Walk });
})();
