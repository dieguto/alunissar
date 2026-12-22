// PROTOTYPE - NOT FOR PRODUCTION
// Quem anda: junta a física (Walker), o corpo animado e os efeitos, e conhece o gesto de fincar bandeira.
// O astronauta e o robô são o mesmo tipo de ator com números e corpos diferentes. O astronauta ainda arranca
// bandeira, leva nas costas, dá mortal, cai e se levanta; o robô sabe sair do porão sozinho e seguir o astronauta
// quando ninguém o controla.
//
// O que acontece vira um evento em `events`, e quem se interessa esvazia a lista:
//   flip · landed { turns, back, how } · fall { why } · up · planted { flag } · took { flag } · dropped { flag }
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { clamp, sat, DEG } = M;
  const STILL = { move: [0, 0], run: false, jump: false };
  const STAGGER = 1.5; // m/s que o corpo torto ganha para o lado em que está caindo
  const LIFT = { time: 0.95, grab: 0.42, crouch: 0.95 }; // s para pegar do chão, quando a mão fecha e quanto agacha
  // tranco em quem é pego: quanto sobra da própria corrida, quanto vem da de quem pegou, e rad/s que o corpo gira
  const TACKLE = { keep: 0.5, share: 0.45, spin: 2.3, twist: 0.5 };

  class Actor {
    /**
     * @param {{surface: LUA.Surface, solids: Function, fx: LUA.Effects, body: object, spec: object, object: object,
     * kind: 'astronaut'|'robot', print: string, reach: number}} o
     *   print: nome do carimbo da pegada · reach: a que distância à frente fica o mastro (m)
     */
    constructor({ surface, solids, fx, body, spec, object, kind, print, reach }) {
      Object.assign(this, { surface, fx, body, object, kind, print, reach });
      this.walker = new LUA.Walker({ terrain: surface, spec, solids });
      /** Bandeira do gesto em curso, e a que vai nas costas. */
      this.flag = null;
      this.load = null;
      this.gesture = null;
      this.pace = 1;
      this.events = [];
      this.effort = 0;
      this.lamp = false;
      this.active = false;
      this.looking = { yaw: 0, pitch: 0 };
      object.rig = body.rig;
      this.headBones = body.rig.mask(...(kind === 'robot' ? ['neck', 'head', 'eyes'] : ['head']));
    }

    get pos() { return this.walker.pos; }
    get yaw() { return this.walker.yaw; }
    get ahead() { return this.toward(this.yaw); }
    /** Com as mãos numa bandeira: fincando, arrancando ou pegando do chão. */
    get planting() { return !!this.flag; }
    /** Ocupado demais para outra coisa. */
    get busy() { return this.planting; }
    toward(yaw) { return Q.rotate(Q.y(yaw), [0, 0, -1]); }

    place(x, z, yaw) {
      this.walker.place(x, z, yaw);
      this.body.reset();
      this.flag = this.load = this.gesture = null;
      this.effort = 0;
      this.events = [];
      this.animate(1 / 60);
      return this;
    }

    // ---- bandeira ----------------------------------------------------------------------------------------
    /** Onde o mastro entraria com o corpo virado para `yaw`. */
    spot(yaw = this.yaw) {
      const p = V.mad(this.pos, this.toward(yaw), this.reach);
      return [p[0], this.surface.terrain.height(p[0], p[2]), p[2]];
    }

    /**
     * Começa a fincar. A vareta gira até ±35° para o pano pegar sol do lado de quem finca.
     * @param {number} design índice em LUA.flagDesigns @param {number} seed @param {number[]} sun direção do Sol
     * @returns {LUA.Flag} a bandeira nova, já no mundo e ainda dobrada
     */
    plant(design, seed, sun) {
      const pos = this.spot(), yaw = this.sunward(sun);
      return this.grab(new LUA.Flag({ pos, yaw, design, seed, by: this.kind }), 'plant');
    }

    /** Rumo da vareta em que o pano pega mais sol do lado de quem finca. @param {number[]} sun */
    sunward(sun) {
      const facing = turn => {
        const n = Q.rotate(Q.y(this.yaw + turn), [0, 0, 1]);
        return n[0] * sun[0] + n[2] * sun[2];
      };
      let turn = 0;
      for (let a = -35; a <= 35; a += 5) if (facing(a * DEG) > facing(turn)) turn = a * DEG;
      return this.yaw + turn;
    }

    /** Põe as mãos numa bandeira. @param {'plant'|'pull'|'lift'} how */
    grab(flag, how) {
      this.flag = flag;
      this.how = how;
      this.pushes = flag.pushes;
      this.opened = flag.open;
      this.gesture = null;
      this.reaching = 0;
      return flag;
    }

    /**
     * Acompanha o gesto: um baque a cada empurrão e o farfalhar quando a vareta abre.
     * @returns {LUA.Flag|null} a bandeira, no quadro em que ela fica de pé
     */
    follow() {
      const f = this.flag;
      if (!f) return null;
      if (f.pushes !== this.pushes) {
        this.pushes = f.pushes;
        this.fx.drive(f.pos);
      }
      if (!this.opened && f.swing() > 0.05) {
        this.opened = true;
        this.fx.unfurl(f.pos);
      }
      if (!f.done) return null;
      this.flag = null;
      this.events.push({ type: 'planted', flag: f });
      return f;
    }

    /** O que as mãos estão fazendo, no formato da animação. */
    handling() {
      const f = this.flag;
      return f ? { type: 'plant', t: f.progress, grips: f.grips() } : this.gesture;
    }

    // ---- quadro a quadro ---------------------------------------------------------------------------------
    /**
     * @param {number} dt
     * @param {{move: number[], run: boolean, jump: boolean, face?: number}} command
     * @param {number} gravity
     * @returns {LUA.Flag|null} bandeira que acabou de ficar de pé
     */
    update(dt, command, gravity) {
      const w = this.walker, planted = this.follow(dt);
      this.move(dt, this.planting ? STILL : this.burden(command), gravity);
      this.effort = M.damp(
        this.effort, sat(w.speed / w.spec.run) * 0.9 + (w.grounded ? 0 : 0.1), w.speed > 2 ? 0.12 : 0.07, dt
      );
      if (this.gesture) {
        this.gesture.t += dt / this.gesture.time;
        if (this.gesture.t >= 1 || w.speed > 0.5 && !this.gesture.moving) this.gesture = null;
      }
      this.animate(dt);
      return planted;
    }

    /** O pedido de quem manda, já com o fôlego deste corpo e o peso do que ele leva. */
    burden(command) {
      const k = this.pace * (this.load ? LUA.tune.carry_pace : 1);
      return k === 1 ? command : { ...command, move: command.move.map(v => v * k) };
    }

    /** A física deste quadro e o que ela deixa no chão. */
    move(dt, command, gravity) {
      const w = this.walker, before = w.leapt;
      w.update(dt, command, gravity);
      if (w.leapt && !before) this.fx.jump(this.print, w.pos, w.vel);
      if (w.impact) this.fx.landing(this.print, w.pos, w.impact, w.vel);
    }

    /** Só o corpo, sem física: a escada e a tela de título usam direto. */
    animate(dt, action = null) {
      const w = this.walker;
      const steps = this.body.update(dt, {
        ...w,
        yawRate: w.yawRate,
        look: this.looking,
        effort: this.effort,
        action: action || this.handling(),
        ...this.mood(),
      });
      for (const s of steps) this.fx.footfall(this.print, s, w.vel);
      if (this.load) this.load.ride(this.body.mount(), this.surface.height(w.pos[0], w.pos[2]));
    }

    mood() { return {}; }

    /** Desiste do gesto em curso, se for um que se larga no meio. */
    quit() { }

    /** Vira a cabeça para um ponto do mundo, até onde o pescoço deixa. */
    lookAt(p) {
      const d = V.sub(p, this.body.head().pos);
      this.looking = {
        yaw: clamp(M.angle(this.yaw, Math.atan2(-d[0], -d[2])), -1.2, 1.2),
        pitch: clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.7, 0.7),
      };
    }

    lookAhead() { this.looking = { yaw: 0, pitch: 0 }; }

    /** Em primeira pessoa a câmera fica no lugar da cabeça: só ela some, e a sombra continua inteira. */
    behindEyes(on) { this.object.skip = on ? this.headBones : 0; }

    /** Farol da cabeça, para a lista de lanternas da cena. */
    beam() {
      const h = this.body.head();
      return {
        pos: V.mad(h.pos, h.fwd, 0.16),
        dir: h.fwd,
        cos: Math.cos(30 * DEG),
        reach: 52,
        soft: 26,
        color: this.kind === 'robot' ? [74, 80, 90] : [78, 71, 60],
      };
    }

    /** Esfera que os outros não atravessam; `soft`: gente, esbarra mas não derruba. */
    sphere() {
      const s = this.walker.spec;
      return { x: this.pos[0], y: this.pos[1] + s.height * 0.5, z: this.pos[2], r: s.radius * 0.9, soft: true };
    }
  }

  class Astronaut extends Actor {
    constructor(o) {
      super({
        ...o,
        body: new LUA.AstronautBody((x, z) => o.surface.height(x, z)),
        spec: LUA.astronautSpec(),
        kind: 'astronaut',
        print: 'boot',
        reach: 0.44,
      });
      this.flip = null;
      this.tumble = null;
      this.rise = null;
      this.pressed = false;
      this.wish = false;
    }

    /** No chão: caindo, deitado ou se levantando. */
    get fallen() { return !!(this.tumble || this.rise); }
    get busy() { return this.planting || this.fallen || !!this.flip; }
    /** Parou de rolar e já dá para pedir para levantar. */
    get lying() { return !!this.tumble && this.tumble.age > 0.5 && this.tumble.settled; }

    place(x, z, yaw) {
      this.flip = this.tumble = this.rise = null;
      return super.place(x, z, yaw);
    }

    wave() {
      if (!this.busy && this.walker.grounded) this.gesture = { type: 'wave', t: 0, time: 3 };
    }

    /** Os dois braços para o alto. */
    cheer() {
      if (!this.busy && this.walker.grounded) this.gesture = { type: 'cheer', t: 0, time: 2.4 };
    }

    mood() {
      const { flip, tumble, rise } = this;
      if (!this.flag || this.how !== 'lift') return { flip, tumble, rise };
      return { flip, tumble, rise, crouch: LIFT.crouch * Math.sin(Math.PI * sat(this.reaching)) };
    }

    // ---- bandeira dos outros
    /** Começa a arrancar a bandeira que está à frente. */
    uproot(flag) {
      this.grab(flag, 'pull');
      flag.pull(LUA.tune.steal_time);
    }

    /** No meio de arrancar dá para desistir: o mastro assenta de volta no buraco. */
    quit() {
      if (!this.flag || this.how !== 'pull') return;
      this.flag.leave();
      this.flag = null;
    }

    /** Agacha para pegar uma bandeira caída. */
    lift(flag) { this.grab(flag, 'lift'); }

    /** Finca de novo, à frente, a que vinha nas costas. @param {number[]} sun */
    replant(sun) {
      const flag = this.load;
      this.load = null;
      flag.again(this.spot(), this.sunward(sun));
      return this.grab(flag, 'plant');
    }

    /** Fica com uma bandeira nas costas, tirada do chão ou de alguém. */
    receive(flag) {
      this.load = flag;
      flag.ride(this.body.mount(), this.surface.height(this.pos[0], this.pos[2]), true);
    }

    /** Entrega a que vai nas costas a quem pegou. @returns {LUA.Flag|null} */
    handOver() {
      const flag = this.load;
      this.load = null;
      return flag;
    }

    follow(dt) {
      const f = this.flag;
      if (!f || this.how === 'plant') return super.follow();
      if (this.how === 'lift') {
        const before = this.reaching;
        this.reaching += dt / LIFT.time;
        if (before < LIFT.grab && this.reaching >= LIFT.grab) this.take(f, false);
        if (this.reaching >= 1) this.flag = null;
        return null;
      }
      super.follow();
      if (this.flag && f.loose) {
        this.flag = null;
        this.take(f, true);
      }
      return null;
    }

    take(flag, pulled) {
      this.receive(flag);
      if (pulled) this.fx.uproot(flag.foot);
      this.events.push({ type: 'took', flag });
    }

    handling() {
      const f = this.flag;
      if (!f || this.how !== 'lift') return super.handling();
      // as mãos descem até onde o traje deixa, na direção do mastro caído
      const low = V.mad(this.pos, this.ahead, 0.38), side = V.mul(this.side, 0.16), y = this.pos[1] + 0.52;
      return {
        type: 'lift',
        t: this.reaching,
        grips: [V.sub([low[0], y, low[2]], side), V.add([low[0], y, low[2]], side)],
      };
    }

    /** Larga o que tiver nas mãos e nas costas. @param {number[]} vel para onde o corpo vai */
    letGo(vel) {
      const { flag, load } = this;
      this.flag = this.load = null;
      if (flag && flag.tug) flag.leave(); // a meio caminho de sair, ela assenta de volta
      else if (flag && flag !== load && flag.knock(vel, true)) this.events.push({ type: 'dropped', flag });
      if (!load) return;
      const at = V.mad(this.pos, this.ahead, -0.3);
      load.drop([at[0], this.surface.terrain.height(at[0], at[2]), at[2]], V.len(vel) > 0.3 ? vel : this.side);
      this.events.push({ type: 'dropped', flag: load });
    }

    /** Pegou alguém: as duas mãos para a frente, sem parar de correr. */
    shove() { this.gesture = { type: 'shove', t: 0, time: 0.6, moving: true }; }

    /**
     * Foi pego: um tranco no rumo de quem vinha e o corpo vai para o chão.
     * @param {LUA.Astronaut|LUA.Robot} by quem pegou
     */
    tackled(by) {
      const away = V.norm(V.sub([this.pos[0], 0, this.pos[2]], [by.pos[0], 0, by.pos[2]]));
      const T = LUA.tune, side = V.cross(away, [0, 1, 0]);
      const run = V.mad(V.mul(this.walker.vel, TACKLE.keep), by.walker.vel, TACKLE.share);
      const vel = V.limit(V.mad([run[0], 0, run[2]], away, T.tackle_push), T.lope_speed);
      const spin = V.mad(V.mul(side, -TACKLE.spin), [0, 1, 0], TACKLE.twist);
      this.fall({ vel: V.add(vel, [0, T.tackle_lift, 0]), spin, why: 'tackle' });
    }

    move(dt, command, gravity) {
      const fresh = command.jump && !this.pressed;
      this.pressed = command.jump;
      if (this.tumble) this.lie(dt, command, fresh, gravity);
      else if (this.rise) this.getUp(dt, fresh);
      else this.stand(dt, command, fresh, gravity);
    }

    // ---- de pé e no ar
    stand(dt, command, fresh, gravity) {
      const w = this.walker, T = LUA.tune, left = w.leapt ? w.airLeft(gravity) : 0;
      if (fresh && !this.flip && LUA.Flip.fits(left)) this.somersault(command.move, left);
      if (this.flip) this.flip.update(dt, command.jump, left);
      super.move(dt, command, gravity);
      if (this.flip && w.grounded) this.arrive();
      else if (w.bump && w.bump.speed > T.trip_speed) this.trip(w.bump);
      else if (w.impact > T.hard_fall) this.fall({ vel: w.vel, spin: V.mul(this.side, -1.2), why: 'drop' });
    }

    /** Direita do corpo. */
    get side() { return Q.rotate(Q.y(this.yaw), [1, 0, 0]); }

    /** Começa um mortal: a cabeça vai para o lado do direcional. Sem ele, parado gira para trás e correndo para a frente. */
    somersault(stick, left) {
      const { ahead } = this, along = stick[0] * ahead[0] + stick[1] * ahead[2];
      const back = Math.hypot(...stick) < 0.2 ? this.walker.speed < 1 : along < 0;
      this.flip = new LUA.Flip({ side: this.side, back, left });
      this.gesture = null;
      this.fx.whirl(this.pos);
      this.events.push({ type: 'flip', back });
    }

    /** Fim do mortal: em pé, tropeçando ou no chão. */
    arrive() {
      const { flip, walker: w } = this, how = flip.verdict();
      this.flip = null;
      if (how === 'fall') {
        this.fall({ vel: w.vel, spin: V.mul(flip.axis, Math.min(flip.rate, 2.4)), why: 'flip' });
        return;
      }
      if (how === 'stumble') { // corre atrás do próprio peso
        const toward = Math.sign(flip.error) * (flip.back ? -1 : 1);
        w.vel = V.mad(w.vel, this.ahead, toward * STAGGER);
        this.gesture = { type: 'balance', t: 0, time: 1.1, moving: true };
      }
      this.events.push({ type: 'landed', turns: flip.turns, back: flip.back, how });
    }

    /** Bateu correndo: na altura das pernas passa por cima, na do peito volta de costas. */
    trip({ speed, away, high }) {
      const into = V.mul(away, -1), side = V.cross(into, [0, 1, 0]), { vel } = this.walker;
      this.fall(high
        ? { vel: V.add(V.mad(vel, away, speed * 0.35), [0, 0.5, 0]), spin: V.mul(side, 1.5), why: 'trip' }
        : { vel: V.add(V.mad(vel, into, speed * 0.7), [0, 0.8, 0]), spin: V.mul(side, -2.6), why: 'trip' });
    }

    // ---- no chão
    /**
     * Perde o equilíbrio: a partir daqui o corpo é um sólido solto.
     * @param {{vel?: number[], spin?: number[], why: string}} o why: flip, trip, drop, jet ou tackle
     */
    fall({ vel = this.walker.vel, spin = [0, 0, 0], why }) {
      const { p, q } = this.body.root, { walker: w } = this;
      this.tumble = new LUA.Tumble({ ground: this.surface, solids: w.solids, p, q, vel, spin });
      this.flip = this.rise = this.gesture = null;
      this.wish = false;
      this.letGo(vel);
      w.stand();
      this.events.push({ type: 'fall', why });
    }

    /** Rola e escorrega até parar. Pedir para pular ou andar, mesmo ainda rolando, faz levantar assim que der. */
    lie(dt, command, fresh, gravity) {
      const t = this.tumble, w = this.walker;
      t.update(dt, gravity);
      if (t.hits.length) this.fx.thud(t.hits);
      const y = this.surface.height(t.com[0], t.com[2]);
      w.pos = [t.com[0], Math.max(y, t.com[1] - LUA.Tumble.COM[1]), t.com[2]];
      w.vel = [...t.vel];
      this.wish = this.wish || fresh || Math.hypot(...command.move) > 0.3;
      if (!this.wish || !this.lying) return;
      this.rise = new LUA.Rise({ tumble: t, ground: this.surface, time: LUA.tune.rise_time });
      this.tumble = null;
      w.vel = [0, 0, 0];
    }

    getUp(dt, fresh) {
      const r = this.rise, w = this.walker;
      if (fresh) r.hurry(0.12);
      r.update(dt);
      w.pos = V.damp(w.pos, r.feet, 6, dt);
      if (!r.done) return;
      this.rise = null;
      w.place(r.feet[0], r.feet[2], r.yaw).stand(0.35);
      this.events.push({ type: 'up' });
    }

    sphere() {
      if (!this.fallen) return super.sphere();
      const at = this.tumble ? this.tumble.com : V.add(this.pos, [0, 0.4, 0]);
      return { x: at[0], y: at[1], z: at[2], r: 0.4, soft: true };
    }
  }

  class Robot extends Actor {
    constructor(o) {
      super({
        ...o,
        body: new LUA.RobotBody((x, z) => o.surface.height(x, z)),
        spec: LUA.robotSpec(),
        kind: 'robot',
        print: 'paw',
        reach: 0.92,
      });
      this.state = 'stowed';
      this.fold = 1;
      this.idle = 0;
      this.stuck = 0;
      this.haste = false;
      this.happy = 0;
      this.solidsOut = this.walker.solids;
    }

    get out() { return this.state === 'free'; }

    /** Guarda no porão. @param {number[]} at piso do porão, no mundo @param {number} yaw direção da saída */
    stow(at, yaw) {
      this.state = 'stowed';
      this.fold = 1;
      this.idle = 0;
      this.home = { at, yaw };
      this.walker.place(at[0], at[2], yaw);
      this.walker.pos[1] = at[1];
      this.body.reset();
      this.flag = null;
      this.animate(1 / 60);
    }

    /** Acorda, levanta e desce a rampa sozinho. */
    leave() {
      if (this.state !== 'stowed') return;
      this.state = 'waking';
      this.walker.solids = () => [];
      this.fx.audio.play('robotOn');
    }

    bark() {
      this.fx.audio.play('bark');
      this.happy = 2.2;
    }

    mood() {
      return {
        fold: this.fold,
        flags: this.flag ? 5 : 6,
        mood: this.happy > 0 ? 'happy' : this.idle > 3.5 ? 'rest' : undefined,
      };
    }

    /** Comando de quem ainda está saindo do porão. */
    exit(dt) {
      this.fold = Math.max(0, this.fold - dt / 1.1);
      const r = this.surface.ramp;
      if (!r || this.fold > 0.15) return STILL;
      const along = (this.pos[0] - r.hinge[0]) * r.dir[0] + (this.pos[2] - r.hinge[2]) * r.dir[1];
      if (along > r.run + 1.5) {
        this.state = 'free';
        this.walker.solids = this.solidsOut;
        return STILL;
      }
      return { move: r.dir.map(v => v * 0.62), run: false, jump: false, face: this.home.yaw };
    }

    /** Comando de quem segue o astronauta: chega perto, para, e senta depois de um tempo. @param {number[]} target */
    heel(dt, target) {
      const dx = target[0] - this.pos[0];
      const dz = target[2] - this.pos[2];
      const far = Math.hypot(dx, dz);
      const near = LUA.tune.robot_follow;
      const moving = this.walker.speed > 0.3;
      if (far < (moving ? near * 0.8 : near * 1.5)) {
        this.stuck = 0;
        return STILL;
      }
      // parado querendo andar: tem pedra na frente, contorna
      this.stuck = moving ? Math.max(0, this.stuck - dt) : this.stuck + dt;
      const side = this.stuck > 0.4 ? 1.1 : 0;
      const a = Math.atan2(dz, dx) + side;
      const pace = clamp((far - near * 0.6) / 4, 0.35, 1);
      if (this.stuck > 1.6) this.stuck = 0;
      this.haste = far > near * (this.haste ? 1.3 : 1.9); // de longe vem galopando, e só volta ao passo já perto
      return { move: [Math.cos(a) * pace, Math.sin(a) * pace], run: this.haste, jump: false };
    }

    /** @param {{command?: object, target?: number[]}} o comando de quem joga, ou o ponto a seguir */
    live(dt, { command, target }, gravity) {
      this.happy = Math.max(0, this.happy - dt);
      if (this.state === 'stowed') {
        this.animate(dt);
        return null;
      }
      const order = this.state === 'waking' ? this.exit(dt) : command || (target ? this.heel(dt, target) : STILL);
      this.idle = this.walker.speed > 0.1 || this.busy || command && Math.hypot(...command.move) > 0
        ? 0
        : this.idle + dt;
      return this.update(dt, order, gravity);
    }
  }

  LUA.Astronaut = Astronaut;
  LUA.Robot = Robot;
})();
