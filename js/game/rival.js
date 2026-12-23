// PROTOTYPE - NOT FOR PRODUCTION
// O cérebro de uma nação que ninguém controla. Ele manda no mesmo corpo e na mesma nave que quem joga, com os mesmos
// comandos: pousa, desce a escada, finca a base e, daí em diante, a cada meio segundo compara tudo o que dá para fazer
// (roubar, pegar do chão, caçar um ladrão, defender) pelo que rende por segundo e fica com o melhor. Ele nunca é mais
// rápido que uma pessoa: o nível de dificuldade só muda a pressa da nave, o fôlego, a ousadia, o tempo de reação e quantas
// vezes ele se lembra de empurrar, de arremessar e do jipe (chauffeur.js).
//
//   voar (fly) -> escada (climb) -> jogar (play), com um plano de cada vez: found, guard, steal, fetch, chase, repel,
//   deliver
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp, lerp, smooth, TAU } = M;
  const STILL = { move: [0, 0], run: false, jump: false };

  // ---- quanto vale cada coisa. O valor é dividido pelos segundos que ela leva
  const WORTH = {
    flag: 1,          // um ponto
    mine: 0.35,       // é a minha própria bandeira
    win: 0.6,         // com ela eu ganho
    deny: 1.1,        // sem ela o outro não ganha
    repel: 1.1,       // pôr para fora quem entrou na minha base
    guard: 0.006,     // ficar em casa, já por segundo
    rest: 0.02,       // o mesmo, logo depois de marcar um ponto
  };
  const REST = { all: [30, 60], ace: [6, 16] }; // s de descanso dos comuns e do inspirado
  const PAUSE = 6;    // s somados a qualquer plano: sem isso só o que está perto valeria
  const STICK = { foot: 1.3, jeep: 1.8 }; // o plano em curso vale mais: ninguém muda de ideia por um centésimo, menos ainda embalado
  const CROWD = 0.35; // para cada um que já está indo ao mesmo lugar
  const PILE = 0.4;   // para cada bandeira a mais na base visada: base cheia impõe respeito, e a partida anda para o fim
  const HASTE = 300;  // s até esse respeito pesar em dobro: partida comprida se decide
  const OWNER = { near: 4, far: 26, least: 0.3, most: 0.9 }; // m do dono até a bandeira, e a chance de roubar dele
  const WARY = { least: 0.35, most: 0.8 }; // chance de roubar com o Caramelo de guarda, do mais medroso ao mais ousado
  const MEMORY = 2.5; // s em que ele ainda vai atrás de quem sumiu no escuro
  const DUSK = [0.55, 0.12]; // parte do Sol que falta sumir quando o primeiro acende o farol, e o último
  const TIRED = 25;   // s em casa até ficar parado perder a graça
  const SOUR = 4;     // s sem insistir no que acabou de dar errado

  const SAFE = 3;     // m do próprio círculo: daí em diante, quem leva bandeira só para com um empurrão

  // ---- corpo
  const BRAKE = 1.6;                    // m/s² com que se conta para parar no lugar
  const CLOSE = 1.7;                    // m do mastro em que as mãos assumem
  const GLANCE = 0.12, SIGHT = 9;       // s entre duas olhadas no caminho e m à frente
  const CHASED = 12;                    // m: com alguém mais perto que isto no encalço ninguém para para respirar
  // s até o encontro em que vale pular por cima, e m/s com que se aproximam · car: idem, para o jipe. Ele é mais comprido e mais
  // rápido, e quem corre aos saltos passa quase um segundo no ar: precisa decidir antes · pace: m/s de quem já está correndo
  const LEAP = { from: 1.6, car: 2.6, to: 0.9, closing: 4, hold: 0.42, pace: 2.5 };
  // s antes de o jipe passar em que ele percebe que está no caminho: most, menos react por segundo de reação · idle: fração
  // disso para quem está parado em casa, olhando em volta · aside: m que sai para o lado
  const ALERT = { most: 4, react: 2, idle: 0.6, aside: 3 };
  const PATROL = { foot: 24, jeep: 60 }; // m: de até onde ele volta para tirar alguém da própria base
  // arremesso de fuga. Começa com alguém a near m ou a soon s de encostar, a base a mais de home m e o outro sem estar no
  // caminho dela (cosseno). Solta quando a marca chega a goal m do centro da base, a far m daqui, ou com o outro a last m
  const LOB = { near: 4.5, soon: 1.8, home: 22, ahead: 0.35, goal: 3, far: 45, last: 1.9 };
  const NEST = { away: 15, reach: 8 };  // m da nave até a base, e quanto procurar em volta
  const ROW = 1.7;                      // m do centro da base até as bandeiras que chegam
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const reach = (p, at) => Math.hypot(p[0] - at[0], p[2] - at[1]);

  class Rival {
    /**
     * @param {{arena: LUA.Arena, side: object, landed?: boolean, ace?: boolean}} o
     *   landed: começa ao pé da escada, sem voar · ace: o adversário inspirado desta partida
     */
    constructor({ arena, side, landed = false, ace = false }) {
      const { rng } = arena;
      Object.assign(this, { arena, side, rng, world: arena.world, team: side.team, body: side.body, ship: side.ship });
      const level = this.level = arena.level;
      /**
       * Jeito de cada um, sorteado por partida: nenhuma nação é melhor nem pior por ser ela.
       * daring: pula por cima e arranca com o dono chegando · guard: gosta de ficar em casa · show: comemora com mortal ·
       * rest: s em casa depois de cada ponto
       */
      this.temper = {
        daring: rng.range(...level.daring), guard: rng.range(0.4, 1), show: rng.next(),
        rest: rng.range(...(ace ? REST.ace : REST.all)) * level.rest,
      };
      this.mood = arena.match.teams.map(() => 1);
      Object.assign(this, {
        plan: { kind: 'guard', score: 0 }, chore: null, stunt: null, sour: new Map(), think: 0, moody: 0, glance: 0,
        course: null, bored: 0, jam: 0, detour: null, hop: 0, nerve: null, aside: 0, grudge: null, fist: null, hound: null, loft: false,
        mark: 0, post: null, nest: null, trail: new Map(),
        /** s do quadro em curso. */
        step: 0,
        tries: 0, spree: null,
        rest: rng.range(0, this.temper.rest),
        /** Fôlego, de 0 a 1. Quem esvazia (`winded`) anda até encher de novo, e quem acaba de descer da nave também. */
        wind: 0, winded: level.breath > 0,
      });
      this.wheels = new LUA.Chauffeur(this);
      if (landed) this.park(); else this.launch();
    }

    get match() { return this.arena.match; }
    /** m/s que dá para fazer agora: de jipe, correndo, ou andando se está sem fôlego. */
    get speed() {
      if (this.body.ride) return this.wheels.speed;
      return this.winded ? LUA.tune.walk_speed : LUA.tune.lope_speed;
    }
    /** m/s de uma viagem longa a pé, com as paradas para respirar. */
    get cruise() {
      const { sprint, breath } = this.level, { walk_speed: walk, lope_speed: run } = LUA.tune;
      return breath ? (run * sprint + walk * breath) / (sprint + breath) : run;
    }

    update(dt, gravity) { this[this.phase](dt, gravity); }

    /** Correr gasta fôlego. Andar, parar e ir sentado devolvem. */
    breathe(dt) {
      const { sprint, breath } = this.level, { ride, walker: { speed, spec } } = this.body;
      if (!breath) return;
      this.wind = clamp(this.wind + (!ride && speed > spec.walk * 1.35 ? -dt / sprint : dt / breath), 0, 1);
      if (this.wind === 0) this.winded = true;
      if (this.wind === 1) this.winded = false;
    }

    /** O jipe, se vem para cima dele e ele já percebeu. @param {number} [heed] atenção, de 0 a 1 */
    car(heed = 1) { return this.arena.garage.menace(this.body, heed * (ALERT.most - ALERT.react * this.level.react)); }

    /** Assustado ou defendendo a base, corre até sem fôlego. */
    get rushed() { return this.plan.kind === 'repel' || this.nearest(this.arena.threats(this.side)) < CHASED; }
    /** m até o mais próximo destes corpos. */
    nearest(bodies) { return Math.min(...bodies.map(b => flat(b.pos, this.body.pos))); }

    // ---- voo e escada -----------------------------------------------------------------------------------------
    /** No alto, vindo de fora da arena, virado para a zona de pouso. */
    launch() {
      const { ship, side, rng, arena, world } = this, T = LUA.tune, [x, z] = arena.outward(side.zone);
      const far = T.match_distance * rng.range(0.85, 1.15), up = T.match_height * rng.range(0.85, 1.15);
      const at = [side.zone[0] + x * far, side.zone[1] + z * far];
      ship.reset();
      ship.lander.place({
        pos: [at[0], world.terrain.height(...at) + up, at[1]], vel: [x * -10, -4, z * -10], yaw: Math.atan2(x, z),
      });
      this.phase = 'fly';
      this.target = side.zone;
    }

    /** Já no chão, ao pé da escada. */
    park() {
      const { ship, side, arena, world } = this, [x, z] = arena.outward(side.zone);
      ship.reset();
      ship.lander.settle(...side.zone, Math.atan2(x, z));
      ship.hatch = ship.want.hatch = 1;
      world.fx.scorch(ship.lander);
      this.stepOff(ship.ladder());
    }

    fly(dt, gravity) {
      const { ship, world, rng } = this, l = ship.lander;
      this.giveWay(l);
      l.update(dt, LUA.autopilot(l, this.target, world.size, this.level.descent), gravity);
      world.fx.engine(dt, l);
      for (const e of l.events.splice(0)) {
        if (e.type === 'touch') world.fx.touch(l, e.down);
        if (e.type === 'crash') this.launch();
        if (e.type !== 'landed') continue;
        world.fx.scorch(l);
        ship.want.hatch = 1;
        this.phase = 'climb';
        this.rung = -rng.range(0.7, 2); // m de escada a mais: o tempo de abrir a porta
      }
    }

    /** Tem outra nave onde esta ia pousar: escolhe outro lugar. */
    giveWay(l) {
      const [x, z] = this.target, taken = (px, pz) => this.world.ships.some(s => s !== this.ship
        && Math.hypot(s.lander.pos[0] - px, s.lander.pos[2] - pz) < 16);
      if (l.altitude > 9 && taken(x, z)) this.target = this.world.flattest(x, z, 42, (px, pz) => !taken(px, pz));
    }

    climb(dt) {
      const { body, ship, side } = this, { climb_speed: pace, climb_hurry: hurry } = LUA.tune;
      this.rung += pace * (this.level.hurried ? hurry : 1) * dt;
      if (this.rung < 0) return;
      if (!side.crew.out) {
        side.crew.out = true;
        this.ladder = ship.ladder();
        const [x, , z] = this.ladder.at(0);
        body.place(x, z, this.ladder.yaw);
      }
      ship.climb(dt, body, this.ladder, this.rung);
      if (this.rung >= this.ladder.total) this.stepOff(this.ladder);
    }

    /** Pé no chão: daqui para a frente ele joga. */
    stepOff({ foot, yaw }) {
      this.side.crew.out = true;
      if (this.phase !== 'climb') this.body.place(foot[0], foot[2], yaw);
      else this.body.walker.place(foot[0], foot[2], yaw);
      this.match.leave(this.team);
      this.phase = 'play';
      this.think = this.rng.range(0.3, 1.2);
      this.plan = { kind: 'guard', score: 0 };
    }

    // ---- ver ---------------------------------------------------------------------------------------------------
    /**
     * Onde este corpo está ou, se acabou de sumir no escuro, onde foi visto por último.
     * @returns {{pos: number[], vel: number[]}|null}
     */
    track(who) {
      const { arena, side, trail, match: { clock } } = this;
      if (arena.sees(side, who)) trail.set(who, { pos: who.pos.slice(), vel: who.walker.vel.slice(), at: clock });
      const last = trail.get(who);
      return last && clock - last.at < MEMORY ? last : null;
    }

    /** Cada um acende o farol quando o escuro o incomoda, e apaga quando a luz volta. */
    lights() {
      const { arena: { eclipse: { light }, sides }, body, team } = this;
      body.lamp = light < lerp(...DUSK, team.index / sides.length);
    }

    // ---- decidir -----------------------------------------------------------------------------------------------
    play(dt, gravity) {
      const { body, rng } = this;
      this.step = dt;
      this.lights();
      this.think -= dt;
      this.moody -= dt;
      if (this.arena.open) this.rest -= dt;
      this.hop = Math.max(0, this.hop - dt);
      if (this.spree && (this.spree.left -= dt) <= 0) this.spree = null;
      for (const [k, t] of this.sour) if (t > dt) this.sour.set(k, t - dt); else this.sour.delete(k);
      if (this.moody <= 0) { // de tempos em tempos muda com quem se implica
        this.moody = rng.range(10, 18);
        this.mood = this.mood.map(() => rng.range(0.65, 1.35));
      }
      this.breathe(dt);
      if (this.think <= 0 && !body.fallen) {
        this.think = this.level.react * rng.range(0.7, 1.3);
        if (body.planting) this.flinch(); else this.decide();
      }
      const order = this.command(dt);
      this.scuffle();
      this.escape();
      body.update(dt, order, gravity);
    }

    /** Fica com o plano que rende mais por segundo. */
    decide() {
      const same = (a, b) => a.kind === b.kind && a.piece === b.piece && a.prey === b.prey;
      const list = this.options();
      for (const o of list) if (same(o, this.plan)) o.score *= this.body.ride ? STICK.jeep : STICK.foot;
      const best = list.reduce((a, b) => b.score > a.score ? b : a), before = this.plan;
      this.plan = best;
      if (same(best, before)) return;
      this.chore = this.post = this.course = null;
      if (best.kind !== 'guard') this.stunt = null;
      this.bored = this.aside = 0;
      this.wheels.replan();
    }

    options() {
      const { team, arena, match, temper } = this;
      if (match.winner) return [{ kind: 'guard', score: 1 }];
      if (!team.base) return [{ kind: 'found', score: 1 }];
      if (team.load) return [{ kind: 'deliver', score: 1 }];
      const list = [{
        kind: 'guard',
        // com a base trancada não há o que guardar: é a hora de sair de novo
        score: team.lock > 0 ? 0 : Math.max(WORTH.guard * temper.guard * Math.exp(-this.bored / TIRED), this.rest > 0 ? WORTH.rest : 0),
      }];
      if (!arena.open) return list;
      for (const piece of match.pieces) {
        const o = piece.home === team || this.sour.has(piece) ? null : this.weigh(piece);
        if (o) list.push(o);
      }
      for (const foe of arena.sides) {
        const o = foe.team === team ? null : this.intruder(foe);
        if (o) list.push(o);
      }
      return list;
    }

    /** Quanto rende ir atrás desta bandeira agora, ou null se não dá. */
    weigh(piece) {
      const { team, body, match, arena, side, temper } = this, at = arena.where(piece), from = body.pos;
      const back = p => Math.hypot(p[0] - team.base[0], p[2] - team.base[1]) / (this.cruise * LUA.tune.carry_pace);
      let worth = WORTH.flag + (piece.owner === team ? WORTH.mine : 0);
      if (match.score(team) + 1 >= match.goal) worth += WORTH.win;
      const { flight } = piece.flag, wait = flight ? flight.time - flight.t : 0;
      let kind = 'fetch', time = Math.max(this.wheels.time(at), wait) + 1.2, odds = 0.9, prey = null;
      if (piece.carrier) {
        prey = arena.side(piece.carrier);
        const seen = this.track(prey.body);
        if (this.spares(prey) || !seen) return null;
        const { vel, pos: at } = seen, t = LUA.leadTime([from[0], from[2]], this.speed, [at[0], at[2]], [vel[0], vel[2]]);
        const left = Math.max(0, reach(at, piece.carrier.base) - match.ring) / Math.max(prey.body.walker.speed, 2);
        if (!(t < left - 0.4) || piece.carrier.down) return null;
        kind = 'chase';
        time = t;
        odds = clamp((left - t) / 9, 0.25, 0.85);
        if (match.score(piece.carrier) + 1 >= match.goal) worth += WORTH.deny;
        return { kind, piece, prey, score: this.rate({ worth, odds, time: time + back(V.mad(at, vel, t)), piece }) };
      }
      if (piece.home) {
        if (piece.home.lock > time) return null; // trancada, e continua trancada quando eu chegar
        kind = 'steal';
        const owner = arena.side(piece.home);
        const seen = piece.home.out && !piece.home.down && this.track(owner.body); // não viu o dono: acha que ele saiu
        const far = seen ? flat(seen.pos, at) : Infinity;
        odds = lerp(OWNER.least, OWNER.most, smooth(OWNER.near, OWNER.far, far));
        time += LUA.tune.steal_time;
        odds *= PILE ** ((match.score(piece.home) - 1) * (1 + match.clock / HASTE));
        if (owner === arena.home && arena.guard.ready) odds *= lerp(WARY.least, WARY.most, temper.daring);
      } else if (arena.sides.some(o => o !== side && match.awake(o.team) && !o.team.load && flat(o.body.pos, at) < flat(from, at) - 2)) {
        odds = 0.4; // alguém chega antes
      }
      return { kind, piece, score: this.rate({ worth, odds, time: time + back(at), piece }) };
    }

    /** Valor por segundo. Se já tem gente indo à mesma bandeira ou à mesma base, fica para depois. */
    rate({ worth, odds, time, piece }) {
      const rush = o => o.brain && o.brain !== this && o.brain.plan.piece
        && (o.brain.plan.piece === piece || piece.home && o.brain.plan.piece.home === piece.home);
      const others = this.arena.sides.filter(rush).length;
      return worth * odds * CROWD ** others * this.mood[(piece.home || piece.owner).index] / (time + PAUSE);
    }

    /** Alguém entrou na minha base e dá tempo de chegar nele. */
    intruder(foe) {
      const { match, team, body, temper } = this, far = flat(body.pos, foe.body.pos);
      if (!match.risk(foe.team, team) || foe.team.load || !match.score(team) || this.spares(foe)) return null;
      if (far > (body.ride ? PATROL.jeep : PATROL.foot) || !this.track(foe.body)) return null;
      const time = far / Math.max(this.speed, LUA.tune.lope_speed);
      return { kind: 'repel', prey: foe, score: WORTH.repel * lerp(0.6, 1, temper.guard) / (time + PAUSE) };
    }

    /**
     * Derrubou alguém. Em vez de ficar de guarda em cima de quem caiu, quase sempre parte para o contra-ataque: um vai à
     * base vazia do outro, e a disputa anda.
     */
    floored(foe) {
      if (!this.rng.chance(lerp(0.5, 1, this.temper.daring))) return;
      this.spree = { foe, left: LUA.tune.rival_spree };
      this.rest = 0;
    }

    /** No contra-ataque, quem acabou de cair não interessa mais. */
    spares(foe) { return !!this.spree && this.spree.foe === foe; }

    /** Arrancando a bandeira e o dono vem vindo: os afoitos arriscam, os outros largam e fogem. */
    flinch() {
      const { body, temper, rng } = this;
      if (!body.flag || !body.flag.tug) return;
      const left = (1 - body.flag.tug.t) * body.flag.tug.time;
      const soon = Math.min(...this.arena.threats(this.side).map(b => (flat(b.pos, body.pos) - 1) / Math.max(b.walker.speed, 1)));
      if (soon > left - 0.1 || !rng.chance(1 - temper.daring * 0.8)) return;
      body.quit();
      this.sour.set(this.plan.piece, SOUR);
      this.decide();
    }

    // ---- agir --------------------------------------------------------------------------------------------------
    /** O comando deste quadro. */
    command(dt) {
      const { body } = this;
      if (body.fallen) { // querer andar é o que faz levantar. O plano de antes da queda caducou: de pé, decide de novo
        this.chore = this.stunt = null;
        this.wheels.drop();
        this.think = 0;
        return { ...STILL, move: [0, -1] };
      }
      if (body.planting) return STILL;
      if (body.ride) return this.wheels.command(dt);
      if (this.match.winner === this.team && !this.stunt) this.party(this.rng.chance(0.5));
      if (this.stunt) return this.perform(dt);
      if (this.chore) return this.toil(dt);
      this.glance -= dt;
      return this.wheels.command(dt) || this[this.plan.kind](dt);
    }

    /** Começa um serviço com as mãos. */
    work(job) {
      this.chore = this.arena.errand(this.side, job);
      return STILL;
    }

    toil(dt) {
      const { chore } = this, order = chore.update(dt);
      if (order) return order;
      this.chore = null;
      if (chore.why) { // deu errado: tenta outra coisa, ou outro lugar
        if (this.plan.piece) this.sour.set(this.plan.piece, SOUR);
        this.nest = null;
        this.tries++;
        this.think = 0;
      }
      return STILL;
    }

    /** Anda da nave até um lugar plano, na direção do centro da arena, e ali finca a primeira. */
    found() {
      if (!this.nest) this.nest = this.settle();
      if (reach(this.body.pos, this.nest) > 0.9) return this.run(this.nest, { stop: 0.3 });
      return this.work({ act: 'found' });
    }

    settle() {
      const { world, arena, match, ship, tries } = this, p = ship.lander.pos;
      const [ox, oz] = arena.outward([p[0], p[2]]), turn = tries * 0.9, away = NEST.away + tries * 5;
      const dx = -ox * Math.cos(turn) + oz * Math.sin(turn), dz = -oz * Math.cos(turn) - ox * Math.sin(turn);
      return world.flattest(p[0] + dx * away, p[2] + dz * away, NEST.reach, (x, z) => match.roomAt([x, 0, z])
        && !world.fixed(x, z, match.ring).length && Math.hypot(x - p[0], z - p[2]) > match.ring + 3);
    }

    /** Em casa: anda de um lado para outro perto das bandeiras, de olho em quem está mais perto. */
    guard(dt) {
      const { team, body, arena, rng, side, match } = this;
      this.bored += dt;
      const foes = arena.sides.filter(o => o !== side && o.team.out && arena.sees(side, o.body));
      const near = foes.reduce((a, b) => !a || flat(b.body.pos, body.pos) < flat(a.body.pos, body.pos) ? b : a, null);
      if (near) body.lookAt(V.add(near.body.pos, [0, 1.4, 0])); else body.lookAhead();
      const car = this.car(ALERT.idle);
      if (car) return this.sidestep(car);
      this.aside = 0;
      if (!team.base) return STILL;
      if (!this.post) {
        const [x, z] = arena.outward(team.base), a = Math.atan2(-x, -z) + rng.range(-1.3, 1.3), r = match.ring * 0.5;
        this.post = { at: [team.base[0] + Math.sin(a) * r, team.base[1] + Math.cos(a) * r], left: rng.range(2.5, 6) };
      }
      if (reach(body.pos, this.post.at) > 0.6) return this.run(this.post.at, { stop: 0.4, easy: reach(body.pos, this.post.at) < 8 });
      this.post.left -= dt;
      if (this.post.left <= 0) this.post = null;
      return near ? { ...STILL, face: Math.atan2(body.pos[0] - near.body.pos[0], body.pos[2] - near.body.pos[2]) } : STILL;
    }

    /** Sai do caminho do jipe pelo lado em que está. Escolhe uma vez por encontro, para não hesitar no meio da linha dele. */
    sidestep({ pos, walker: { vel } }) {
      const p = this.body.pos, k = ALERT.aside / Math.hypot(vel[0], vel[2]);
      this.aside = this.aside || ((p[0] - pos[0]) * vel[2] - (p[2] - pos[2]) * vel[0] < 0 ? -1 : 1);
      return this.run([p[0] + this.aside * vel[2] * k, p[2] - this.aside * vel[0] * k]);
    }

    steal() { return this.approach(); }
    fetch() { return this.approach(); }

    /** Vai até uma bandeira que está no chão, de pé ou caída, e põe as mãos nela. A que vem voando, espera embaixo. */
    approach() {
      const { piece } = this.plan, { flag } = piece, { arena } = this;
      if (flag.flight) {
        const [x, , z] = arena.where(piece);
        this.body.lookAt(arena.middle(flag));
        return this.run([x, z], { stop: 0.3, shy: true });
      }
      const at = flag.fall ? arena.middle(flag) : flag.foot;
      this.body.lookAt(V.add(at, [0, 1, 0]));
      if (flat(this.body.pos, at) > CLOSE) return this.run([at[0], at[2]], { stop: 0.5, shy: true });
      return this.work({ act: piece.home ? 'take' : 'lift', piece });
    }

    chase() { return this.hunt(); }
    repel() { return this.hunt(); }

    /** Corre para onde o outro vai estar, não para onde ele está. */
    hunt() {
      const { body } = this, { prey } = this.plan, seen = this.track(prey.body);
      if (!seen) { // perdeu de vista
        this.think = 0;
        return STILL;
      }
      const { pos: p, vel } = seen;
      body.lookAt(V.add(p, [0, 1.2, 0]));
      const t = Math.min(LUA.leadTime([body.pos[0], body.pos[2]], this.speed, [p[0], p[2]], [vel[0], vel[2]]), 2.5);
      return this.run([p[0] + vel[0] * t, p[2] + vel[2] * t], { prey: prey.body });
    }

    /** Leva para casa. Com alguém no encalço, finca assim que pisa no círculo; senão, na fila com as outras. */
    deliver() {
      const { body, team, match, arena, side } = this, slot = this.slot();
      body.lookAhead();
      const hunted = arena.sides.some(o => o !== side && match.awake(o.team) && flat(o.body.pos, body.pos) < 9);
      if (!body.aiming && match.inside(body.pos, team, -0.8) && (hunted || reach(body.pos, slot) < 0.9)) return this.work({ act: 'plant' });
      return this.run(slot, { stop: 0.44, shy: true });
    }

    /** Lugar livre mais perto em volta da primeira bandeira. */
    slot() {
      const { team, world, body, tries } = this;
      let best = null;
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 + tries * 0.4, at = [team.base[0] + ROW * Math.cos(a), team.base[1] + ROW * Math.sin(a)];
        if (world.flags.some(f => reach(f.foot, at) < 1.1)) continue;
        if (!best || reach(body.pos, at) < reach(body.pos, best)) best = at;
      }
      return best || team.base;
    }

    // ---- correr ------------------------------------------------------------------------------------------------
    /**
     * Um quadro de corrida até um ponto, desviando do que houver no caminho.
     * @param {number[]} to [x, z] @param {{stop?: number, prey?: object, easy?: boolean, shy?: boolean}} [o]
     *   stop: a que distância parar · prey: corpo que se quer atingir, então não freia · easy: sem correr · shy: foge de
     *   quem pode pegar
     */
    run(to, { stop = 0, prey = null, easy = false, shy = false } = {}) {
      const { body } = this, w = body.walker, p = body.pos, dx = to[0] - p[0], dz = to[1] - p[2], all = Math.hypot(dx, dz);
      const far = all - stop;
      if (far < 0.08) return STILL;
      const want = [dx / all, dz / all], close = prey && flat(prey.pos, p) < 2.5;
      const top = easy || this.winded && !this.hasty ? w.spec.walk : w.spec.run;
      const speed = prey ? top : Math.min(top, Math.sqrt(2 * BRAKE * far));
      if (this.glance <= 0 || !this.course) {
        this.glance = GLANCE;
        this.hasty = this.winded && this.rushed;
        this.course = this.lookout(want, speed, prey, shy);
      }
      this.unjam(speed);
      const c = Math.cos(this.course.turn), s = Math.sin(this.course.turn);
      const dir = close ? want : [want[0] * c - want[1] * s, want[0] * s + want[1] * c];
      const run = speed > w.spec.walk * 1.1, k = speed / (run ? w.spec.run : w.spec.walk);
      return { move: dir.map(v => v * k), run, jump: this.hop > 0 };
    }

    /** Olha em volta e escolhe o desvio. */
    lookout(want, speed, prey, shy) {
      const { arena, side, body } = this, p = body.pos, car = this.car();
      const foes = [...(shy ? arena.threats(side) : []), ...(car ? [car] : [])];
      this.leap(foes);
      if (this.detour) return { turn: this.detour.turn };
      return LUA.steer({
        at: [p[0], p[2]], want, speed: Math.max(speed, 1), reach: Math.min(SIGHT, 2 + speed * 1.7),
        radius: body.walker.spec.radius, blocks: arena.blocks(p, SIGHT, [body, prey]),
        foes: foes.map(f => ({ x: f.pos[0], z: f.pos[2], vx: f.walker.vel[0], vz: f.walker.vel[2] })),
        last: this.course ? this.course.turn : 0,
      });
    }

    /** Querendo andar e sem sair do lugar: dá um passo para o lado. */
    unjam(speed) {
      const { body, detour, step } = this;
      if (detour) {
        detour.left -= step;
        if (detour.left <= 0) {
          this.detour = null;
          this.glance = 0; // olha de novo já no próximo quadro
        }
        return;
      }
      this.jam = speed > 1 && body.walker.grounded && body.walker.speed < 0.35 ? this.jam + step : 0;
      if (this.jam < 1.2) return;
      this.jam = 0;
      this.detour = { turn: this.rng.chance(0.5) ? 1.7 : -1.7, left: 0.9 };
    }

    /**
     * Vem alguém de frente, ou o jipe: quem tem coragem pula por cima. A decisão é uma só por encontro. Por cima de gente só
     * quem já corre; por cima do jipe também quem está parado, que de lado não daria tempo.
     */
    leap(foes) {
      const { body, temper, rng } = this, w = body.walker;
      if (!w.grounded) return;
      for (const f of foes) {
        const d = [f.pos[0] - w.pos[0], f.pos[2] - w.pos[2]], far = Math.hypot(...d) || 1e-6;
        const closing = ((w.vel[0] - f.walker.vel[0]) * d[0] + (w.vel[2] - f.walker.vel[2]) * d[1]) / far;
        const t = (far - (f.reach || LUA.tune.touch_reach)) / Math.max(closing, 0.01);
        if (!f.car && (w.speed < LEAP.pace || closing < LEAP.closing)) continue;
        if (t > (f.car ? LEAP.car : LEAP.from) || t < LEAP.to || this.nerve === f) continue;
        this.nerve = f;
        if (rng.chance(temper.daring)) this.hop = LEAP.hold;
      }
      if (!foes.includes(this.nerve)) this.nerve = null;
    }

    // ---- empurrar ---------------------------------------------------------------------------------------------
    /**
     * Alguém chegou perto. A decisão de empurrar é uma por encontro; a hora varia, e quem reage devagar erra mais: a mão
     * sai antes de o outro chegar ou depois que ele já encostou.
     */
    scuffle() {
      const { body, arena, side, rng, level: { push, react } } = this;
      if (body.busy || body.tired > 0) return;
      const foe = arena.targets(side).filter(b => flat(b.pos, body.pos) < 5 && this.riles(b))
        .reduce((a, b) => !a || flat(b.pos, body.pos) < flat(a.pos, body.pos) ? b : a, null);
      if (foe !== this.grudge) {
        this.grudge = foe;
        this.fist = foe && rng.chance(push) ? rng.range(0.1 - react * 0.15, 0.25 + react * 0.4) : null;
      }
      if (this.fist === null) return;
      const { way, far } = LUA.push.between(body, foe), closing = V.dot(V.sub(body.walker.vel, foe.walker.vel), way);
      if (V.dot(body.ahead, way) > 0.2 && far - Math.max(0, closing) * this.fist < LUA.tune.push_reach) body.push(foe);
    }

    /** Este corpo merece um empurrão? De quem leva bandeira o contato já a toma: só vale se ele está quase em casa. */
    riles(who) {
      const { match, arena, team, plan } = this, foe = arena.sides.find(s => s.body === who);
      if (!foe) return true; // o robô
      if (foe.team.load) return reach(who.pos, foe.team.base) < match.ring + SAFE || match.risk(team, foe.team);
      return match.risk(team, foe.team) || match.risk(foe.team, team) || !!plan.piece && plan.piece.home === foe.team;
    }

    // ---- arremessar -------------------------------------------------------------------------------------------
    /**
     * Quem leva bandeira corre menos que quem vem atrás. Joga ela para casa e corre leve até onde vai cair: enquanto está
     * no ar, não há o que tomar dele. A decisão é uma por perseguidor.
     */
    escape() {
      const { body, team, rng, level } = this;
      if (body.aiming) {
        this.release();
        return;
      }
      if (!team.load || !team.base || this.chore || body.busy || !body.walker.grounded) return;
      const hound = this.chaser();
      if (hound !== this.hound) {
        this.hound = hound;
        this.loft = !!hound && rng.chance(level.toss);
      }
      if (!this.loft || !body.aim()) return;
      this.loft = false;
      this.mark = Infinity;
    }

    /** Quem está para me pegar pelas costas ou de lado, com a base ainda longe. */
    chaser() {
      const { body, team: { base }, side, arena } = this, p = body.pos, far = reach(p, base);
      if (far < LOB.home) return null;
      return arena.threats(side).find(f => {
        const way = V.sub(f.pos, p), gap = Math.hypot(way[0], way[2]) || 1e-6;
        if ((way[0] * (base[0] - p[0]) + way[2] * (base[1] - p[2])) / (gap * far) > LOB.ahead) return false;
        const v = V.sub(body.walker.vel, f.walker.vel), closing = (v[0] * way[0] + v[2] * way[2]) / gap;
        return gap < LOB.near || (gap - LUA.tune.touch_reach) / Math.max(closing, 0.01) < LOB.soon;
      }) || null;
    }

    /** De braço armado, olha a marca se aproximar de casa e solta na hora certa. */
    release() {
      const { body, team: { base }, arena, side } = this, { to } = body.preview(), left = reach(to, base);
      body.point(Math.atan2(body.pos[0] - base[0], body.pos[2] - base[1]));
      const full = left > this.mark - 0.3; // com a força toda, a marca só anda o que eu ando
      if (full || left < LOB.goal || flat(to, body.pos) > LOB.far || this.nearest(arena.threats(side)) < LOB.last) body.hurl();
      this.mark = left;
      this.think = 0; // assim que ela sair da mão, escolhe de novo o que fazer
    }

    // ---- festa ------------------------------------------------------------------------------------------------
    /** Fincou uma na base. @param {boolean} scored é ponto, não a primeira */
    rejoice(scored) {
      const { rng, temper, arena, side } = this;
      this.plan = { kind: 'guard', score: 0 };
      if (this.spree) { // sem tempo para festa
        this.think = 0.4;
        return;
      }
      if (scored) this.rest = temper.rest * rng.range(0.7, 1.3);
      this.think = scored ? 2 : 1;
      if (arena.threats(side).length || !rng.chance(scored ? 0.9 : 0.4)) return;
      this.party(scored && rng.chance(temper.show));
    }

    party(flip) {
      this.stunt = new LUA.Party(flip ? 'flip' : 'cheer');
      this.think = flip ? 5 : 2.4;
    }

    perform(dt) {
      const order = this.stunt.update(dt, this.body);
      if (this.stunt.over) this.stunt = null;
      return order;
    }
  }

  LUA.Rival = Rival;
})();
