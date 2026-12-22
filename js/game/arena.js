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
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  class Arena {
    /**
     * @param {{world: LUA.World, nations: object[], rng: LUA.math.Rng, landed?: boolean, bots?: boolean}} o
     *   nations: quem joga é a primeira · landed: todos começam já no chão · bots: a primeira também joga sozinha
     */
    constructor({ world, nations, rng, landed = false, bots = false }) {
      const T = LUA.tune;
      Object.assign(this, { world, rng, dog: null });
      this.match = new LUA.Match({ nations, ring: T.base_ring, gap: T.base_gap, shield: T.shield_time });
      this.radius = T.arena_side / (2 * Math.sin(Math.PI / nations.length));
      this.center = [0, -this.radius];
      const zones = this.zones(nations.length);
      this.sides = [world.home, ...world.invite(nations.slice(1))].map((crew, i) => ({
        team: this.match.teams[i], crew, ship: crew.ship, body: crew.astronaut, zone: zones[i],
        design: LUA.nationFlag(crew.nation), brain: null,
      }));
      const ace = this.sides[rng.int(1, nations.length - 1)];
      for (const side of this.sides.slice(bots ? 0 : 1)) {
        side.brain = new LUA.Rival({ arena: this, side, landed, ace: side === ace });
      }
    }

    /** O lado de quem joga. */
    get home() { return this.sides[0]; }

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

    /** Onde está uma bandeira: nas costas de alguém ou no pé do mastro. */
    where(piece) { return piece.carrier ? this.side(piece.carrier).body.pos : piece.flag.foot; }

    // ---- o que as mãos podem fazer --------------------------------------------------------------------------
    /** Bandeira mais próxima que este lado pode pegar, a até `reach` metros. */
    within(side, reach) {
      let best = null, least = reach;
      for (const piece of this.match.pieces) {
        if (piece.carrier || piece.home === side.team) continue;
        const { flag } = piece, far = flat(side.body.pos, flag.fall ? this.middle(flag) : flag.foot);
        if (far < least) [best, least] = [piece, far];
      }
      return best;
    }

    /** Meio do mastro de uma bandeira caída. */
    middle(flag) { return V.add(flag.foot, LUA.quat.rotate(flag.q, [0, 1, 0])); }

    /**
     * O serviço que as mãos deste lado têm agora.
     * @returns {{act: 'found'|'plant'|'take'|'lift', piece?: object}|{why: string}|null} found: fincar a primeira, que
     * vira base · plant: fincar na base a que trouxe · why: chave de LUA.text.deny · null: nada por perto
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
        lift: () => body.lift(piece.flag),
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
    /** Corpos que podem pegar este lado agora. */
    threats(side) {
      const { match } = this;
      const list = this.sides.filter(o => match.risk(side.team, o.team)).map(o => o.body);
      if (this.dog && side !== this.home && match.risk(side.team, this.home.team, true)) list.push(this.dog);
      return list;
    }

    /** Os dois corpos se encostam? Quem passa por cima não é pego. */
    meets(a, b) {
      const T = LUA.tune;
      return flat(a.pos, b.pos) < T.touch_reach && Math.abs(a.pos[1] - b.pos[1]) < T.touch_height;
    }

    touch() {
      const { match, sides, home, dog } = this;
      sides.forEach((a, i) => sides.slice(i + 1).forEach(b => {
        if (!this.meets(a.body, b.body)) return;
        const [p, q] = [a.body, b.body], way = V.norm(V.sub([q.pos[0], 0, q.pos[2]], [p.pos[0], 0, p.pos[2]]));
        const r = match.meet(a.team, b.team, V.dot(p.walker.vel, way) + V.dot(q.walker.vel, way));
        if (r) this.caught(this.side(r.by), this.side(r.victim));
      }));
      if (!dog) return;
      for (const s of sides) if (this.meets(dog, s.body) && match.risk(s.team, home.team, true)) this.caught(home, s, dog);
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
      }
    }

    /** O jato de uma nave derrubou bandeiras: as que estavam de pé numa base param de contar. */
    blown() { for (const { piece } of this.world.knocked) if (piece && piece.home) this.match.topple(piece); }

    // ---- terreno para os cérebros ------------------------------------------------------------------------------
    /** Tudo o que barra o caminho a até `reach` metros: pedras, naves e gente parada. @param {object[]} skip corpos */
    blocks(p, reach, skip) {
      const { world } = this, top = p[1] + HEAD;
      const list = [...world.fixed(p[0], p[2], reach), ...world.hulls(p[0], p[2], reach + 6)].filter(s => s.y - s.r < top);
      for (const who of world.people) {
        if (!skip.includes(who) && who.walker.speed < 1 && flat(who.pos, p) < 4) list.push({ x: who.pos[0], z: who.pos[2], r: 0.4 });
      }
      return list;
    }

    // ---- quadro a quadro --------------------------------------------------------------------------------------
    /** Chamar depois de mover o corpo de quem joga e repassar os eventos dele a `happened`. */
    update(dt, gravity) {
      const { match, sides } = this;
      this.blown();
      for (const s of sides) {
        if (s.brain) {
          s.brain.update(dt, gravity);
          for (const e of s.body.events.splice(0)) this.happened(s, e);
        }
        s.team.at = s.body.pos;
      }
      if (!match.winner) this.touch();
      match.update(dt);
    }
  }

  LUA.Arena = Arena;
})();
