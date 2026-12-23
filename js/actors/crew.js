// PROTOTYPE - NOT FOR PRODUCTION
// Quem anda: junta a física (Walker), o corpo animado e os efeitos, e conhece o gesto de fincar bandeira.
// O astronauta e o robô são o mesmo tipo de ator com números e corpos diferentes. O astronauta ainda arranca
// bandeira, leva nas costas, arremessa, empurra, dá mortal, cai e se levanta; o robô sabe sair do porão sozinho e seguir
// o astronauta quando ninguém o controla.
//
// O que acontece vira um evento em `events`, e quem se interessa esvazia a lista:
//   flip · landed { turns, back, how } · fall { why } · up · planted { flag } · took { flag } · tossed { flag } ·
//   dropped { flag } · aboard · ashore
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
  // empurrão, em frações do gesto: os braços esticam em `from` e voltam em `to`; quem empurra parado entra com um passo
  // até `step`. room: m entre o centro de um corpo e o peito dele · high e low: m do chão em que as palmas pegam gente e
  // robô · crouch: quanto agacha para empurrar o robô
  const PUSH = { time: 0.7, from: 0.12, to: 0.62, step: 0.3, room: 0.2, high: 1.3, low: 0.66, crouch: 0.8 };
  // quem leva: rad/s de giro para cada m/s do tranco, que pega acima do centro de massa, e o mais que o corpo gira
  const SHOVED = { turn: 1.32, most: 3.2 };
  const STEADY = 0.2; // m/s: abaixo disso quem recua já manda nas próprias pernas
  // jogado para fora do jipe: m/s que ele sai dali, no mínimo, e rad/s que gira, no máximo, para passar por cima da lataria ·
  // flag: m até onde cai a bandeira
  const EJECT = { out: 1.7, up: 1.5, spin: 1.2, flag: 1.9 };
  // arremesso. draw: s para o mastro sair das costas · time: s do gesto depois de soltar, e a fração `gone` em que a
  // bandeira sai da mão · back e out: a mão direita com o braço armado e esticado, m a partir dos pés · left: a outra mão,
  // que aponta · hold: rad que o mastro aponta para cima enquanto se mira · turn e wait: o braço só vai com o corpo a menos
  // de tantos rad do rumo, ou depois de tantos s
  const THROW = {
    draw: 0.3, time: 0.55, gone: 0.32, back: [0.36, 1.5, 0.16], out: [0.3, 1.8, -0.38], left: [-0.2, 1.38, -0.5],
    hold: 28 * DEG, turn: 0.5, wait: 0.7,
  };

  class Actor {
    /**
     * @param {{surface: LUA.Surface, solids: Function, walls?: Function, fx: LUA.Effects, body: object, spec: object,
     * object: object, kind: 'astronaut'|'robot', print: string, reach: number}} o
     *   print: nome do carimbo da pegada · reach: a que distância à frente fica o mastro (m) · walls: (x, z, r) => pedras e
     *   naves a até r metros, em que uma bandeira arremessada bate
     */
    constructor({ surface, solids, walls = () => [], fx, body, spec, object, kind, print, reach }) {
      Object.assign(this, { surface, fx, body, object, kind, print, reach, walls });
      this.walker = new LUA.Walker({ terrain: surface, spec, solids });
      /** Bandeira do gesto em curso, e a que vai nas costas. */
      this.flag = null;
      this.load = null;
      this.gesture = null;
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
    /** Rumo de outro corpo. */
    facing(who) { return Math.atan2(this.pos[0] - who.pos[0], this.pos[2] - who.pos[2]); }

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
      this.effort = M.damp(this.effort, this.strain, w.speed > 2 ? 0.12 : 0.07, dt);
      if (this.gesture) {
        this.gesture.t += dt / this.gesture.time;
        if (this.gesture.t >= 1 || w.speed > 0.5 && !this.gesture.moving) this.gesture = null;
      }
      this.animate(dt);
      return planted;
    }

    /** O quanto as pernas trabalham agora, de 0 a 1. */
    get strain() {
      const w = this.walker;
      return sat(w.speed / w.spec.run) * 0.9 + (w.grounded ? 0 : 0.1);
    }

    /** O pedido de quem manda, já com o peso do que este corpo leva. */
    burden(command) {
      return this.load ? { ...command, move: command.move.map(v => v * LUA.tune.carry_pace) } : command;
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
      /** No jipe, ou no pulo para subir ou descer dele: um LUA.Ride. */
      this.ride = null;
      /** Velocidade que resta de um tranco, com os pés atrás do corpo: { vel, free } ou null. free: basta querer andar. */
      this.reel = null;
      /** s até poder empurrar de novo. */
      this.tired = 0;
    }

    /** No chão: caindo, deitado ou se levantando. */
    get fallen() { return !!(this.tumble || this.rise); }
    get busy() { return this.planting || this.fallen || !!this.flip || this.reeling || this.aiming || !!this.ride; }
    /** Cambaleando: ninguém manda nos próprios pés. */
    get reeling() { return !!this.reel && !this.reel.free; }
    /** Parou de rolar e já dá para pedir para levantar. */
    get lying() { return !!this.tumble && this.tumble.age > 0.5 && this.tumble.settled; }

    get strain() { return this.ride ? 0 : super.strain; }

    place(x, z, yaw) {
      if (this.ride) this.ride.jeep.vacate();
      this.flip = this.tumble = this.rise = this.reel = null;
      this.tired = 0;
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
      const { flip, tumble, rise, gesture: g } = this;
      if (this.ride) return { ride: this.ride };
      if (this.aiming || !this.flag && g && g.type === 'toss') return { flip, tumble, rise };
      if (!this.flag && g && g.type === 'push') {
        const { out, low } = this.pressing(g);
        return low ? { flip, tumble, rise, crouch: PUSH.crouch * out } : { flip, tumble, rise };
      }
      if (!this.flag || this.how !== 'lift') return { flip, tumble, rise };
      return { flip, tumble, rise, crouch: LIFT.crouch * Math.sin(Math.PI * sat(this.reaching)) };
    }

    // ---- bandeira dos outros
    /** Começa a arrancar a bandeira que está à frente. @param {number} [time] s até ela sair do chão */
    uproot(flag, time = LUA.tune.steal_time) {
      this.grab(flag, 'pull');
      flag.pull(time);
    }

    /** No meio de arrancar dá para desistir: o mastro assenta de volta no buraco. Mirando, ele volta para as costas. */
    quit() {
      if (this.aiming) this.gesture = null;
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
      const f = this.flag, g = this.gesture;
      if (!f && g && g.type === 'push') return this.pressing(g);
      if (!f && g && g.type === 'toss') return this.winding(g);
      if (!f || this.how !== 'lift') return super.handling();
      // as mãos descem até onde o traje deixa, na direção do mastro caído
      const low = V.mad(this.pos, this.ahead, 0.38), side = V.mul(this.side, 0.16), y = this.pos[1] + 0.52;
      return {
        type: 'lift',
        t: this.reaching,
        grips: [V.sub([low[0], y, low[2]], side), V.add([low[0], y, low[2]], side)],
      };
    }

    /**
     * Larga o que tiver nas mãos e nas costas.
     * @param {number[]} vel para onde o corpo vai @param {number[]} [at] onde a das costas toca o chão
     */
    letGo(vel, at = V.mad(this.pos, this.ahead, -0.3)) {
      const { flag, load } = this;
      this.flag = this.load = null;
      if (flag && flag.tug) flag.leave(); // a meio caminho de sair, ela assenta de volta
      else if (flag && flag !== load && flag.knock(vel, true)) this.events.push({ type: 'dropped', flag });
      if (!load) return;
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

    // ---- arremessar
    /** Com uma bandeira na mão, escolhendo para onde ela vai. */
    get aiming() {
      const g = this.gesture;
      return !!g && g.type === 'toss' && !g.gone;
    }

    /** Tira das costas a bandeira que leva e arma o braço. A força cresce até soltar. @returns {boolean} deu? */
    aim() {
      if (this.busy || !this.load) return false;
      this.gesture = {
        type: 'toss', t: 0, time: Infinity, moving: true, yaw: this.yaw, force: LUA.tune.throw_least, drawn: 0, let: 0, gone: false,
      };
      return true;
    }

    /** Muda o rumo de quem está mirando. */
    point(yaw) { if (this.aiming && !this.gesture.let) this.gesture.yaw = yaw; }

    /** Solta: o braço vai assim que o mastro estiver na mão e o corpo virado para o rumo. */
    hurl() { if (this.aiming && !this.gesture.let) this.gesture.let = 1e-6; }

    /** O arremesso, quadro a quadro. */
    wind(dt) {
      const g = this.gesture, T = LUA.tune;
      if (!g || g.type !== 'toss' || g.gone) return;
      if (!this.load) {
        this.gesture = null;
        return;
      }
      g.drawn = Math.min(1, g.drawn + dt / THROW.draw);
      if (!g.let) g.force = Math.min(1, g.force + dt * (1 - T.throw_least) / T.throw_charge);
      else if (g.time === Infinity) {
        g.let += dt;
        if (g.drawn === 1 && (Math.abs(M.angle(this.yaw, g.yaw)) < THROW.turn || g.let > THROW.wait)) g.time = THROW.time;
      }
      if (g.t < THROW.gone) return;
      const flag = this.load;
      this.load = null;
      g.gone = true;
      flag.fly(this.cast());
      this.fx.whirl(this.pos);
      this.events.push({ type: 'tossed', flag });
    }

    /**
     * O voo que a bandeira faria se saísse da mão daqui a pouco, no instante em que o braço chega à frente. A marca que
     * quem mira vê e o arremesso de verdade saem desta mesma conta. A corrida e o pulo somam; o sobe e desce da passada, o
     * braço absorve.
     * @param {number} [wait] s até ela sair @returns {LUA.Toss}
     */
    cast(wait = 0) {
      const { walker: w, gesture: { yaw, force }, surface: { terrain } } = this, fall = w.leapt ? LUA.tune.gravity * wait : 0;
      const own = [w.vel[0], w.leapt ? w.vel[1] : 0, w.vel[2]], feet = V.mad(this.pos, own, wait);
      feet[1] = w.leapt ? feet[1] - fall * wait / 2 : terrain.height(feet[0], feet[2]);
      own[1] -= fall;
      return new LUA.Toss({
        from: V.add(feet, Q.rotate(Q.y(yaw), THROW.out)), vel: V.add(own, LUA.Toss.push(yaw, LUA.tune.throw_speed * force)),
        yaw, ground: (x, z) => terrain.height(x, z), walls: this.walls,
      });
    }

    /** Para onde vai a bandeira de quem está mirando agora. @returns {LUA.Toss|null} */
    preview() {
      const g = this.gesture;
      return this.aiming ? this.cast((g.time === Infinity ? THROW.gone : THROW.gone - g.t) * THROW.time) : null;
    }

    /** A mão direita e o mastro dela: atrás do ombro enquanto se mira, à frente e no alto quando a bandeira sai. */
    winding({ t, gone }) {
      const whip = M.smooth(0, THROW.gone, t), place = p => V.add(this.pos, Q.rotate(Q.y(this.yaw), p));
      const hand = place(V.lerp(THROW.back, THROW.out, whip));
      return {
        type: 'toss', t, whip, after: M.smooth(THROW.gone, 0.6, t), armed: !gone, hand, q: LUA.Toss.dart(this.yaw, M.lerp(THROW.hold, 45 * DEG, whip)),
        grips: [place(THROW.left), hand],
      };
    }

    // ---- empurrar e ser empurrado
    /**
     * Estica os dois braços para a frente. O tranco só acontece se alguém estiver ao alcance deles: ver arena.js.
     * @param {Actor} [foe] para quem se virar enquanto o gesto dura @param {number} [yaw] sem ninguém, para que rumo
     * @returns {boolean} deu para começar?
     */
    push(foe = null, yaw) {
      if (this.busy || this.tired > 0) return false;
      this.gesture = { type: 'push', t: 0, time: PUSH.time, moving: true, foe, yaw, spent: false };
      this.tired = LUA.tune.push_rest;
      this.fx.whirl(this.pos);
      return true;
    }

    /** Com os braços esticados, e eles ainda não acertaram ninguém. */
    get pushing() {
      const g = this.gesture;
      return !!g && g.type === 'push' && !g.spent && g.t > PUSH.from && g.t < PUSH.to;
    }

    /** Quem mira anda virado para o rumo; quem empurra se vira para o outro e, se estava parado, entra com um passo. */
    lunge(command) {
      const g = this.gesture;
      if (this.aiming) return { ...command, face: g.yaw };
      if (!g || g.type !== 'push') return command;
      const face = g.foe && !g.spent ? this.facing(g.foe) : g.yaw === undefined ? command.face : g.yaw;
      if (g.spent || g.t > PUSH.step || Math.hypot(...command.move) > 0.2) return { ...command, face };
      const way = this.toward(face === undefined ? this.yaw : face);
      return { ...command, move: [way[0], way[2]], run: false, face };
    }

    /** Onde estão as palmas no meio do empurrão: do peito até o corpo do outro, ou até onde o braço dá. */
    pressing({ t, foe }) {
      const out = M.smooth(0, PUSH.from + 0.05, t) * (1 - M.smooth(PUSH.to, 1, t));
      const room = foe ? LUA.push.between(this, foe).far - PUSH.room : Infinity;
      const far = Math.min(M.lerp(0.34, 1.02, out), Math.max(room, 0.36)), low = foe && foe.kind === 'robot' ? 1 : 0;
      const high = M.lerp(1.16, M.lerp(PUSH.high, PUSH.low, low), out);
      const at = V.add(V.mad(this.pos, this.ahead, far), [0, high, 0]), side = V.mul(this.side, 0.13);
      return { type: 'push', t, out, low, grips: [V.sub(at, side), V.add(at, side)] };
    }

    /** Acertou: o tranco volta para quem empurrou. @param {number[]} back m/s @param {Actor} foe */
    recoil(back, foe) {
      Object.assign(this.gesture, { spent: true, foe });
      this.sway(back, true);
    }

    /**
     * Levou um empurrão. Cai se o pé tivesse de pisar mais longe do que dá; senão recua até parar em cima dele. Quem já
     * está rolando só muda de rumo, e quem estava se levantando volta para o chão.
     * @param {number[]} kick m/s que o corpo ganha, na horizontal @param {number} [lift] e para cima, se cair
     * @returns {boolean} está no chão?
     */
    pushed(kick, lift = 0) {
      const { walker: w, tumble: t } = this;
      if (t) {
        t.vel = V.add(t.vel, [kick[0], lift, kick[2]]);
        return true;
      }
      const speed = V.len(kick), way = V.mul(kick, 1 / speed);
      if (this.ride || this.rise || LUA.push.stride(speed) > this.brace(way)) {
        const spin = Math.min(speed * SHOVED.turn, SHOVED.most), up = lift + (w.grounded ? LUA.tune.tackle_lift : 0);
        this.fall({ vel: V.add(V.add(w.vel, kick), [0, up, 0]), spin: V.mul(V.cross([0, 1, 0], way), spin), why: 'push' });
        return true;
      }
      this.sway(kick, false);
      this.gesture = { type: 'balance', t: 0, time: 1.1, moving: true, jolt: V.dot(way, this.ahead) };
      return false;
    }

    /** Até onde (m) as pernas buscam o chão para segurar um tranco no rumo `way`: só com um pé firme e vendo ele vir. */
    brace(way) {
      const { walker: w } = this, T = LUA.tune;
      if (!w.grounded) return 0;
      const seen = M.smooth(-0.1, 0.55, -V.dot(this.ahead, way)), firm = 1 - M.smooth(w.spec.walk * 1.2, w.spec.run * 0.7, w.speed);
      return M.lerp(T.brace_blind, T.brace_seen, this.planting ? 0 : seen * firm);
    }

    /** Soma um tranco à velocidade. Se o corpo passa a andar para onde ele manda, os pés vão atrás. */
    sway(kick, free) {
      const w = this.walker;
      w.vel = V.add(w.vel, kick);
      if (w.grounded && V.dot(w.vel, kick) > 0) this.reel = { vel: [w.vel[0], 0, w.vel[2]], free };
    }

    /** Cambaleia: a velocidade que sobra morre no ritmo do pêndulo, e o corpo para em cima do pé. */
    stagger(dt, command) {
      const { reel, walker: w } = this, k = 1 / w.spec.walk;
      if (reel.free && (Math.hypot(...command.move) > 0.2 || command.jump)) {
        this.reel = null;
        return command;
      }
      reel.vel = V.mul(reel.vel, Math.exp(-dt * LUA.push.beat()));
      if (!w.grounded || V.len(reel.vel) < STEADY) this.reel = null;
      return { ...STILL, move: [reel.vel[0] * k, reel.vel[2] * k], face: this.yaw };
    }

    move(dt, command, gravity) {
      const fresh = command.jump && !this.pressed;
      this.pressed = command.jump;
      this.tired = Math.max(0, this.tired - dt);
      this.wind(dt);
      if (this.ride) this.drive(dt, command, gravity);
      else if (this.tumble) this.lie(dt, command, fresh, gravity);
      else if (this.rise) this.getUp(dt, fresh);
      else this.stand(dt, command, fresh, gravity);
    }

    // ---- no jipe
    /** Pula para o banco. @param {LUA.Jeep} jeep @param {-1|1} side */
    climbIn(jeep, side) {
      this.gesture = this.reel = null;
      this.ride = new LUA.Ride(jeep, { side, from: this.body.root });
      jeep.driver = this;
      this.fx.jump(this.print, this.pos, this.walker.vel);
      this.events.push({ type: 'aboard' });
    }

    /** Começa a descer, para o lado `side`. */
    climbOut(side) { if (this.ride && !this.ride.leaving) this.ride.leave(side); }

    /** O comando vai para o jipe, e o corpo vai com ele. Fora do banco ninguém pisa nos pedais: ele freia sozinho. */
    drive(dt, { wheel }, gravity) {
      const { ride, walker: w } = this, { jeep } = ride, { rover } = jeep, { yaw } = rover;
      jeep.step(dt, ride.seated && wheel || LUA.Rover.HOLD, gravity);
      ride.update(dt, LUA.tune.jeep_board);
      w.yawRate = dt > 0 ? M.angle(yaw, rover.yaw) / dt : 0;
      Object.assign(w, { pos: ride.feet, vel: rover.vel.slice(), yaw: rover.yaw, grounded: true, leapt: false });
      if (ride.off) this.alight(ride.landing(), rover);
    }

    /** Pisou no chão com a velocidade que o jipe tinha: depressa demais para as pernas, rola. */
    alight([x, , z], { yaw, vel }) {
      const { walker: w } = this, fast = Math.hypot(vel[0], vel[2]);
      this.ride.jeep.vacate();
      w.place(x, z, yaw);
      w.vel = [vel[0], 0, vel[2]];
      this.fx.landing(this.print, w.pos, 1.4, w.vel);
      this.events.push({ type: 'ashore' });
      if (fast > w.spec.run) this.fall({ vel: V.add(w.vel, [0, 0.4, 0]), spin: V.mul(V.cross([0, 1, 0], V.norm(w.vel)), 2.4), why: 'jeep' });
    }

    /** Jogado para fora do banco: a velocidade do tranco, com o bastante para passar por cima da lataria. */
    eject(vel) {
      const { ride } = this, { rover } = ride.jeep, rel = V.sub(vel, rover.vel), out = Math.hypot(rel[0], rel[2]);
      const way = out > 0.3 ? [rel[0] / out, 0, rel[2] / out] : V.norm(V.reject(rover.dir([ride.side, 0, 0]), [0, 1, 0]));
      return { way, vel: V.add(rover.vel, V.add(V.mul(way, Math.max(out, EJECT.out)), [0, Math.max(rel[1], EJECT.up), 0])) };
    }

    // ---- de pé e no ar
    stand(dt, command, fresh, gravity) {
      const w = this.walker, T = LUA.tune, left = w.leapt ? w.airLeft(gravity) : 0;
      if (fresh && !this.flip && LUA.Flip.fits(left)) this.somersault(command.move, left);
      if (this.flip) this.flip.update(dt, command.jump, left);
      super.move(dt, this.reel ? this.stagger(dt, command) : this.lunge(command), gravity);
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
     * @param {{vel?: number[], spin?: number[], why: string}} o why: flip, trip, drop, jet, tackle, push ou jeep
     */
    fall({ vel = this.walker.vel, spin = [0, 0, 0], why }) {
      const { ride, walker: w } = this, { p, q } = ride ? ride.thrown() : this.body.root, out = ride && this.eject(vel);
      if (out) [vel, spin] = [out.vel, V.limit(spin, EJECT.spin)];
      this.tumble = new LUA.Tumble({ ground: this.surface, solids: this.wreck(ride && ride.jeep), p, q, vel, spin });
      this.flip = this.rise = this.gesture = this.reel = null;
      this.wish = false;
      this.letGo(vel, out ? V.mad(this.pos, out.way, EJECT.flag) : undefined);
      if (ride) ride.jeep.vacate();
      w.stand();
      this.events.push({ type: 'fall', why });
    }

    /**
     * O que barra um corpo solto. O jipe também, menos aquele de cujo banco ele acabou de sair e o que vem embalado, que
     * joga o corpo para o lado (garage.js). @param {LUA.Jeep} [from]
     */
    wreck(from) {
      const bars = ({ jeep }) => jeep && jeep !== from && !jeep.rushing;
      return (x, z, r) => this.walker.solids(x, z, r).map(o => bars(o) ? { ...o, soft: false } : o);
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

    /** No jipe, quem ilumina são os faróis dele. */
    beam() { return this.ride ? this.ride.jeep.beam() : super.beam(); }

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
      this.happy = this.shaking = 0;
      /** s que ele ainda fica no chão, de patas dobradas, depois de um empurrão. */
      this.daze = 0;
      this.solidsOut = this.walker.solids;
    }

    get out() { return this.state === 'free'; }

    /** Levou um empurrão: com 62 kg ele sai escorregando e demora a se levantar. @returns {boolean} caiu? */
    pushed(kick) {
      this.walker.vel = V.add(this.walker.vel, kick);
      this.daze = LUA.tune.robot_daze;
      this.gesture = null;
      this.fx.audio.play('robotOff');
      return true;
    }

    /** Salta para sair da frente de alguma coisa. @param {number[]} way rumo na horizontal @param {number} speed m/s @param {number} up m/s */
    spring(way, speed, up) {
      const w = this.walker;
      w.vel = V.mul(way, speed);
      w.leave(up);
      w.leapt = true;
      this.gesture = null;
      this.idle = 0;
    }

    /** Guarda no porão. @param {number[]} at piso do porão, no mundo @param {number} yaw direção da saída */
    stow(at, yaw) {
      this.state = 'stowed';
      this.fold = 1;
      this.idle = this.daze = 0;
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
        mood: this.shaking > 0 ? 'shake' : this.happy > 0 ? 'happy' : this.idle > 3.5 ? 'rest' : undefined,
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

    /** Caído: as patas se dobram, ele espera e levanta sacudindo a poeira. */
    recover(dt) {
      this.daze = Math.max(0, this.daze - dt);
      this.fold = M.toward(this.fold, this.daze > 0.6 ? 0.85 : 0, dt * (this.daze > 0.6 ? 5 : 1.6));
      if (!this.daze) {
        this.fold = 0;
        this.shaking = 1;
      }
      return STILL;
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
      this.shaking = Math.max(0, this.shaking - dt);
      if (this.state === 'stowed') {
        this.animate(dt);
        return null;
      }
      const order = this.state === 'waking' ? this.exit(dt)
        : this.daze > 0 ? this.recover(dt)
          : command || (target ? this.heel(dt, target) : STILL);
      this.idle = this.walker.speed > 0.1 || this.busy || command && Math.hypot(...command.move) > 0
        ? 0
        : this.idle + dt;
      return this.update(dt, order, gravity);
    }
  }

  LUA.Astronaut = Astronaut;
  LUA.Robot = Robot;
})();
