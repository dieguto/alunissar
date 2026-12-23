// PROTOTYPE - NOT FOR PRODUCTION
// O pique-bandeira no mundo: junta as regras (Match), os corpos e as bandeiras de pano. Escolhe onde cada nação
// pousa, confere quem encostou em quem, passa a bandeira de um para outro e dá um cérebro a quem ninguém controla.
// Não sabe de tela, som nem teclas: o que aconteceu fica em `match.events`, e quem se interessa esvazia a lista.
//
// Um lado (`side`) é uma nação em campo: { team, ship, body, zone, brain, design }.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { TAU } = M;
  const ZONE = { reach: 28, clear: 9 }; // m: até onde a zona sai do lugar para achar chão plano, e o raio sem pedra
  const HANDS = 2.6;                    // m até a bandeira que as mãos ainda alcançam com um ou dois passos
  const HEAD = 1.9;                     // m: casco mais alto que isto não atrapalha quem passa embaixo
  const CHEST = 1.2, LYING = 0.3;       // m do chão ao peito de quem está de pé, e de quem está deitado
  const BUMP = 0.36;                    // m do peito em que um mastro voando bate em quem não pode pegá-lo
  const AWAY = 1;                       // s até quem arremessou poder pegar a própria bandeira no ar
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  class Arena {
    /**
     * @param {{world: LUA.World, nations: object[], rng: LUA.math.Rng, level?: object, landed?: boolean, bots?:
     * boolean, jeep?: boolean}} o nations: quem joga é a primeira · level: item de CONFIG.levels · landed: todos começam já
     * no chão · bots: a primeira também joga sozinha · jeep: tem um jipe no meio da arena
     */
    constructor({ world, nations, rng, level = CONFIG.levels[1], landed = false, bots = false, jeep = true }) {
      const T = LUA.tune;
      Object.assign(this, {
        world, rng, level,
        /** Quem joga está no comando do robô? */
        handled: false,
      });
      this.guard = new LUA.Guard({ arena: this, robot: world.robot });
      this.eclipse = new LUA.Eclipse({ ...world.renderer.sky, wait: T.eclipse_wait * nations.length });
      this.match = new LUA.Match({ nations, ring: T.base_ring, gap: T.base_gap, shield: T.shield_time, lock: T.lock_time });
      this.radius = T.arena_side / (2 * Math.sin(Math.PI / nations.length));
      this.center = [0, -this.radius];
      const zones = this.zones(nations.length);
      this.sides = [world.home, ...world.invite(nations.slice(1))].map((crew, i) => ({
        team: this.match.teams[i], crew, ship: crew.ship, body: crew.astronaut, zone: zones[i],
        design: LUA.nationFlag(crew.nation), brain: null,
      }));
      this.garage = new LUA.Garage({ arena: this, jeep: world.jeep, on: jeep });
      const ace = this.sides[rng.int(1, nations.length - 1)];
      for (const side of this.sides.slice(bots ? 0 : 1)) {
        side.brain = new LUA.Rival({ arena: this, side, landed, ace: level.ace && side === ace });
      }
    }

    /** O lado de quem joga. */
    get home() { return this.sides[0]; }

    /** O robô, quando encostar nele derruba: com quem joga no comando ou, de guarda, atrás de um ladrão. */
    get dog() {
      const { world: { robot }, handled, guard } = this;
      return robot.out && !robot.daze && (handled || guard.prey) ? robot : null;
    }

    /**
     * Uma nação em cada canto de um polígono. A zona de quem joga é a do círculo âmbar; as outras ficam ao norte dela,
     * em ordem sorteada.
     */
    zones(n) {
      const { world, radius: r, center, rng } = this, spots = [];
      for (let i = 1; i < n; i++) {
        const a = i * TAU / n;
        spots.push(world.flattest(
          center[0] + r * Math.sin(a), center[1] + r * Math.cos(a), ZONE.reach, (x, z) => !world.fixed(x, z, ZONE.clear).length
        ));
      }
      const order = [[0, 0]];
      while (spots.length) order.push(spots.splice(rng.int(0, spots.length - 1), 1)[0]);
      return order;
    }

    /** De fora para dentro da arena, na direção desta zona: por aí se chega voando. @returns {number[]} [x, z] */
    outward(zone) {
      const x = zone[0] - this.center[0], z = zone[1] - this.center[1], l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    }

    /** Todo mundo já tem base, ou quem falta demorou demais: pode atacar. */
    get open() {
      const { teams, clock, events } = this.match;
      if (this.since === undefined && teams.some(t => t.base)) this.since = clock;
      return teams.every(t => t.base) || this.since !== undefined && clock - this.since > LUA.tune.rival_grace;
    }

    side(team) { return this.sides[team.index]; }

    /** Onde está uma bandeira: com alguém, no pé do mastro ou, se vem voando, onde vai cair. */
    where({ carrier, flag }) { return carrier ? this.side(carrier).body.pos : flag.flight ? flag.flight.to : flag.foot; }

    // ---- o que as mãos podem fazer --------------------------------------------------------------------------
    /** Bandeira mais próxima que este lado pode pegar, a até `reach` metros. */
    within(side, reach) {
      let best = null, least = reach;
      for (const piece of this.match.pieces) {
        const { flag } = piece;
        if (piece.carrier || flag.flight || piece.home === side.team) continue;
        const far = flat(side.body.pos, flag.fall ? this.middle(flag) : flag.foot);
        if (far < least) [best, least] = [piece, far];
      }
      return best;
    }

    /** Meio do mastro de uma bandeira que não está com ninguém: de pé, caída ou voando. */
    middle(flag) { return V.add(flag.pos, LUA.quat.rotate(flag.q, [0, 1, 0])); }

    /**
     * O serviço que as mãos deste lado têm agora.
     * @returns {{act: 'found'|'plant'|'take'|'lift', piece?: object}|{why: string}|null} found: fincar a primeira, que
     * vira base · plant: fincar na base a que trouxe · take: arrancar de uma base · lift: pegar uma que não é de base
     * nenhuma · why: chave de LUA.text.deny · null: nada por perto
     */
    chance(side) {
      const { match } = this, { team, body } = side;
      if (!team.base) return match.roomAt(body.pos) ? { act: 'found' } : { why: 'crowded' };
      if (team.load) return match.inside(body.pos, team) ? { act: 'plant' } : { why: 'outside' };
      const piece = this.within(side, HANDS);
      return piece ? { act: piece.home ? 'take' : 'lift', piece } : null;
    }

    /** O que impede o serviço neste instante: uma chave de LUA.text.deny, ou null. */
    bar(side, act, piece) {
      const { match } = this, { team, body } = side;
      if (act === 'found') return team.base || match.roomAt(body.spot()) ? null : 'crowded';
      if (act === 'plant') return team.load && match.inside(body.pos, team) ? null : 'outside';
      const { hands } = piece;
      return hands && hands !== side && hands.body.flag === piece.flag ? 'busy' : match.denyTake(team, piece);
    }

    /** Manda o corpo fazer o serviço. @param {{act: string, piece?: object}} job @returns {LUA.Chore} */
    errand(side, { act, piece = null }) {
      const { world } = this, { body } = side, { sun } = world.renderer.sky;
      const begin = {
        found: () => world.addFlag(body.plant(side.design, world.serial++, sun)),
        plant: () => body.replant(sun),
        take: () => body.uproot(piece.flag),
        // a que caiu cravada sai com um puxão; a deitada se pega agachando
        lift: () => piece.flag.fall ? body.lift(piece.flag) : body.uproot(piece.flag, LUA.tune.free_time),
      }[act];
      return new LUA.Chore({
        actor: body,
        world,
        flag: piece && piece.flag,
        begin: () => {
          if (piece) piece.hands = side;
          begin();
        },
        allowed: () => this.bar(side, act, piece),
      });
    }

    // ---- quem pega quem -------------------------------------------------------------------------------------
    /** Este lado enxerga este corpo? No escuro do eclipse, só quem está de farol aceso ou a poucos metros. */
    sees(side, who) {
      return !this.eclipse.dark || who.lamp || flat(side.body.pos, who.pos) < LUA.tune.dark_sight;
    }

    /** Corpos que podem pegar este lado agora, entre os que ele vê. */
    threats(side) {
      const { match } = this;
      const list = this.sides.filter(o => match.risk(side.team, o.team)).map(o => o.body);
      if (this.dog && side !== this.home && match.risk(side.team, this.home.team, true)) list.push(this.dog);
      return list.filter(who => this.sees(side, who));
    }

    /** Os dois corpos se encostam? Quem passa por cima não é pego. */
    meets(a, b) {
      const T = LUA.tune;
      if (a.ride || b.ride) return this.garage.meets(a, b);
      return flat(a.pos, b.pos) < T.touch_reach && Math.abs(a.pos[1] - b.pos[1]) < T.touch_height;
    }

    /** Corpos que este lado pode empurrar: gente em pé e sem folga, e o robô dos outros. */
    targets(side) {
      const { sides, match, home, world: { robot } } = this;
      const list = sides.filter(o => o !== side && match.awake(o.team) && !o.body.fallen).map(o => o.body);
      if (side !== home && robot.out && !robot.daze) list.push(robot);
      return list;
    }

    /** Braços esticados contra quem estiver na frente deles. */
    strikes() {
      for (const by of this.sides) {
        if (!by.body.pushing) continue;
        const foe = this.targets(by).find(b => LUA.push.reaches(by.body, b));
        if (foe) this.struck(by, foe);
      }
    }

    /** Acertou: os dois corpos levam o tranco, e as regras ficam sabendo se alguém caiu. @param {object} foe um corpo */
    struck(by, foe) {
      const fell = LUA.push.strike(by.body, foe), victim = this.sides.find(s => s.body === foe);
      this.world.fx.shove(foe.pos, by.body.pos, fell);
      if (!victim) return;
      this.match.push(by.team, victim.team, fell);
      if (fell && by.brain) by.brain.floored(victim);
    }

    touch() {
      const { match, sides, home, dog } = this;
      sides.forEach((a, i) => sides.slice(i + 1).forEach(b => {
        if (!this.meets(a.body, b.body)) return;
        const [p, q] = [a.body, b.body], way = V.norm(V.sub([q.pos[0], 0, q.pos[2]], [p.pos[0], 0, p.pos[2]]));
        const r = match.meet(a.team, b.team, V.dot(p.walker.vel, way) + V.dot(q.walker.vel, way));
        if (r) this.caught(this.side(r.by), this.side(r.victim));
      }));
      const bitten = dog && sides.find(s => this.meets(dog, s.body) && match.risk(s.team, home.team, true));
      if (!bitten) return;
      this.caught(home, bitten, dog);
      if (!this.handled) this.guard.bit();
    }

    /** Pegou: um tranco, a queda, e a bandeira muda de costas. @param {LUA.Robot} [dog] foi o robô quem encostou */
    caught(by, victim, dog = null) {
      const kept = this.match.catch(by.team, victim.team, !dog);
      if (kept) by.body.receive(victim.body.handOver());
      victim.body.tackled(dog || by.body);
      if (dog) return;
      by.body.shove();
      if (by.brain) by.brain.floored(victim);
    }

    // ---- bandeira no ar --------------------------------------------------------------------------------------
    /** Quem está com as mãos livres pega a que passa ao alcance; em quem não pode pegar, o mastro bate e cai. */
    snatch() {
      const { match, sides } = this, T = LUA.tune;
      for (const piece of match.pieces) for (const side of sides) {
        const { flag } = piece, { flight } = flag, { team, body } = side;
        if (!flight || !team.out || flight.by === body && flight.t < AWAY) continue;
        const { off, n } = LUA.Toss.gap(V.add(body.pos, [0, body.fallen ? LYING : CHEST, 0]), flag);
        if (off < T.catch_reach && !body.busy && !match.denyTake(team, piece)) {
          match.take(team, piece, true);
          body.receive(flag);
          body.shove();
        } else if (off < BUMP && !flight.spent) flight.bump(n);
      }
    }

    // ---- o que o corpo fez vira regra -------------------------------------------------------------------------
    /** @param {object} e evento de um LUA.Astronaut */
    happened(side, e) {
      const { match } = this, { team, brain } = side, { flag } = e;
      if (e.type === 'fall') match.fell(team);
      if (e.type === 'up') match.rose(team);
      if (!flag) return;
      if (e.type === 'planted' && !team.base) {
        flag.piece = match.found(team, flag.foot[0], flag.foot[2]);
        flag.piece.flag = flag;
        if (brain) brain.rejoice(false);
      } else if (e.type === 'planted' && flag.piece === team.load) {
        match.deliver(team);
        if (brain) brain.rejoice(true);
      } else if (e.type === 'took' && flag.piece) {
        match.take(team, flag.piece);
      } else if (e.type === 'dropped' && !flag.piece) { // caiu antes de fincar a primeira: tem outra no traje
        this.world.flags = this.world.flags.filter(f => f !== flag);
      } else if (e.type === 'dropped' && flag.piece === team.load) {
        match.drop(team);
      } else if (e.type === 'tossed' && flag.piece === team.load) {
        flag.flight.by = side.body;
        match.toss(team);
      }
    }

    /** O jato de uma nave derrubou bandeiras: as que estavam de pé numa base param de contar. */
    blown() { for (const { piece } of this.world.knocked) if (piece && piece.home) this.match.topple(piece); }

    // ---- terreno para os cérebros ------------------------------------------------------------------------------
    /** Tudo o que barra o caminho a até `reach` metros: pedras, naves, jipe e gente parada. @param {object[]} skip corpos */
    blocks(p, reach, skip) {
      const { world } = this, top = p[1] + HEAD;
      const list = [...world.fixed(p[0], p[2], reach), ...world.hulls(p[0], p[2], reach + 6)].filter(s => s.y - s.r < top);
      list.push(...this.garage.blocks(p, reach));
      for (const who of world.people) {
        if (!skip.includes(who) && !who.ride && who.walker.speed < 1 && flat(who.pos, p) < 4) list.push({ x: who.pos[0], z: who.pos[2], r: 0.4 });
      }
      return list;
    }

    /** A base trancou com alguém arrancando bandeira dela: a mão solta, e o mastro assenta de volta. */
    shut() {
      for (const { body } of this.sides) {
        const piece = body.flag && body.flag.tug && body.flag.piece;
        if (piece && piece.home && piece.home.lock > 0) body.quit();
      }
    }

    // ---- quadro a quadro --------------------------------------------------------------------------------------
    /** Chamar depois de mover o corpo de quem joga e repassar os eventos dele a `happened`. */
    update(dt, gravity) {
      const { match, sides, home, eclipse } = this;
      this.blown();
      if (home.team.base && !match.winner) eclipse.update(dt); // só depois que quem joga tem chão
      for (const s of sides) {
        if (s.brain) {
          s.brain.update(dt, gravity);
          for (const e of s.body.events.splice(0)) this.happened(s, e);
        }
        s.team.at = s.body.pos;
        s.team.reeling = s.body.reeling || !!s.body.ride; // quem dirige tem as mãos no manche
      }
      this.garage.update(dt, gravity);
      this.guard.update(dt);
      this.shut();
      if (!match.winner) {
        this.strikes();
        this.touch();
        this.snatch();
      }
      match.update(dt);
    }
  }

  LUA.Arena = Arena;
})();
