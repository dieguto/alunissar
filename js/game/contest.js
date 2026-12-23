// PROTOTYPE - NOT FOR PRODUCTION
// O pique-bandeira visto por quem joga: é dono da arena, traduz a tecla F em serviço, conta no rádio e no meio da tela
// o que aconteceu com ele, e diz o que aparece na bússola, no chão e no placar. As regras estão em match.js e os
// corpos em arena.js. Atende pelos mesmos nomes que Solo (ver solo.js).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const RING_SEEN = 260; // m: até onde o círculo de uma base é desenhado
  const CROWD = 45;      // m: gente mais perto que isto aparece na bússola
  const GLOOM = 14;      // m: no escuro, só daqui para cá dá para saber quem é
  const TIP = 8;         // s de escuro em que a tecla do farol aparece
  const CURTAIN = 2.6;   // s entre a última bandeira e a cena final
  const SLOW = 2.5;      // m/s: dirigindo mais devagar que isto, aparece a tecla de descer
  const RED = '#ff7657';
  const TALL = { base: 3.6, person: 2.5, jeep: 2, flag: 1.2, mark: 0.3 }; // m: altura das etiquetas
  // marca em que uma bandeira arremessada vai cair: m de raio de perto, e fração da distância, para não sumir de longe
  const SPOT = { least: 1.3, far: 0.055 };

  class Contest {
    /**
     * @param {{game: LUA.Game, nations: number, level?: string, landed?: boolean}} o nations: quantas disputam, com a de
     * quem joga · level: id de CONFIG.levels
     */
    constructor({ game, nations, level, landed = false }) {
      const { world, rng } = game;
      Object.assign(this, { game, calm: false, curtain: 0, raider: null, shot: null, phase: 'wait', gloom: 0 });
      this.hints = { astronaut: LUA.text.hints.contest, robot: LUA.text.hints.tackler, driver: LUA.text.hints.driver };
      this.arena = new LUA.Arena({
        world, rng, landed, nations: CONFIG.nations.slice(0, nations), level: CONFIG.levels.find(l => l.id === level),
      });
      const free = this.designs();
      if (!free.includes(game.design)) game.design = LUA.nationFlag(this.me.nation);
    }

    get match() { return this.arena.match; }
    /** O lado de quem joga, e a nação dele nas regras. */
    get home() { return this.arena.home; }
    get me() { return this.home.team; }
    get drop() { return { height: LUA.tune.match_height, distance: LUA.tune.match_distance }; }
    get rivals() { return this.arena.sides.slice(1); }

    // ---- nave
    opening(auto) {
      this.game.radio.say('race');
      if (auto) this.game.radio.say('auto');
    }

    landed({ grade }) { this.game.hud.toast(LUA.text.landing[grade], 2.6); }

    onFoot(landed) {
      this.match.leave(this.me);
      if (!this.me.base) this.game.radio.say(landed ? 'plantFirst' : 'raceLanded', { urgent: true, once: true });
    }

    wreck(why) { return { title: 'Perdemos essa nave', text: `${LUA.text.crash[why]} ${LUA.text.match.spare}` }; }

    // ---- bandeiras
    /** Até a primeira ficar de pé dá para escolher qualquer desenho que não seja de um adversário. */
    designs() {
      if (this.me.base) return [];
      const taken = this.rivals.map(s => s.design);
      return LUA.flagDesigns.map((_, i) => i).filter(i => !taken.includes(i));
    }

    job(me) {
      const { arena, home, game } = this;
      if (me.kind === 'robot') return { why: 'dog' };
      const found = arena.chance(home);
      if (!found) return { why: 'none' };
      const why = found.why || arena.bar(home, found.act, found.piece);
      if (why) return { why };
      home.design = game.design;
      return { chore: arena.errand(home, found) };
    }

    /** Quem dá para empurrar agora. */
    targets() { return this.arena.targets(this.home); }

    get eclipse() { return this.arena.eclipse; }

    // ---- Caramelo
    get guard() { return this.arena.guard; }

    /** O que ele está fazendo: uma chave de LUA.text.dog. */
    get duty() { return !this.guard.on ? 'heel' : this.guard.rest > 0 ? 'rest' : 'guard'; }

    /** Tecla G: fica na base ou volta. @returns {string|null} o que impede */
    station() {
      const why = this.guard.toggle(), say = LUA.text.match;
      if (why) return why;
      this.shout(this.guard.on ? say.stay : say.heel);
      if (this.guard.on) this.radio('guarding', { once: true });
      return null;
    }

    /** O que o robô faz enquanto ninguém o controla, como LUA.Robot.live espera. */
    heel(dt, owner) { return this.guard.on ? { command: this.guard.order(dt) } : { target: owner.pos }; }

    // ---- jipe
    get garage() { return this.arena.garage; }

    /** Tecla E: sobe, desce ou desvira. */
    ride(me) {
      const { garage, home } = this;
      if (me.kind === 'robot') return null;
      const offer = garage.offer(home);
      if (offer === 'board') return { chore: garage.board(home) };
      if (offer === 'leave') garage.leave(home);
      if (offer === 'right') garage.right(home);
      const why = !offer && !me.busy && garage.reach(me) < LUA.tune.jeep_reach && garage.bar();
      return why ? { why } : null;
    }

    happened(e) { this.arena.happened(this.home, e); }
    planted() { this.game.mission.stats.flags++; }

    // ---- lugares
    visit() { }

    prompts(me) {
      const { arena, home, match, guard, garage, game } = this, { robot, ship } = game.world, say = LUA.text.match.keys, list = [];
      if (this.eclipse.dark && (me.lamp || this.gloom < TIP)) list.push(['L', me.lamp ? say.hide : say.light]);
      if (me.kind === 'robot') return list;
      const offer = garage.offer(home);
      if (offer && !(me.ride && garage.jeep.speed > SLOW)) list.push(['E', say[offer]]);
      if (this.me.load && !me.busy) list.push([say.throwKey, say.toss]);
      const found = me.busy ? null : arena.chance(home);
      if (found && found.act && !arena.bar(home, found.act, found.piece)) list.push(['F', say[found.act](found.piece, this.me)]);
      if (robot.state === 'stowed' && ship.near(me.pos) && this.me.base) list.push(['R', say.dog]);
      if (!guard.used && match.inside(me.pos, this.me)) list.push(['G', say.guard]);
      return list;
    }

    /** Os círculos das bases e o lugar em que vai cair cada bandeira no ar, ou a que estou mirando. */
    marks(at) {
      const { match, me, shot } = this, falling = match.pieces.filter(p => p.flag.flight).map(p => [p.flag.flight.to, p.owner]);
      if (shot && me.load) falling.push([shot.to, me.load.owner]);
      const spots = falling.map(([to, owner]) => ({
        x: to[0], z: to[2], r: Math.max(SPOT.least, Math.hypot(to[0] - at[0], to[2] - at[2]) * SPOT.far), kind: 2,
        color: LUA.nationColor(owner.nation, 0.95),
      }));
      return spots.concat(match.teams.filter(t => t.base && Math.hypot(t.base[0] - at[0], t.base[1] - at[2]) < RING_SEEN).map(t => ({
        x: t.base[0], z: t.base[1], r: match.ring, kind: (t === me && me.load ? 4 : 3) + 0.99 * match.sealed(t),
        color: LUA.nationColor(t.nation, t === me ? 0.95 : 0.8),
      })));
    }

    signs() {
      const { match, arena, garage, me } = this, spot = this.game.mode.focus(), say = LUA.text.match, list = [];
      for (const t of match.teams) if (t.base) list.push(this.baseSign(t));
      if (garage.jeep.out && !garage.jeep.driver) {
        list.push({ at: garage.jeep.pos, name: say.jeep, kind: 'jeep', label: { lift: TALL.jeep, near: 10, rank: 4 } });
      }
      for (const { team, body } of arena.sides) {
        const far = Math.hypot(body.pos[0] - spot[0], body.pos[2] - spot[2]);
        if (team === me || !team.out || far > (this.eclipse.dark ? GLOOM : team.load || body.ride ? Infinity : CROWD)) continue;
        list.push({
          at: body.pos, name: team.nation.name, kind: team.load ? 'carrier' : body.ride ? 'jeep' : 'person', color: team.nation.color,
          edge: !!team.load,
          label: team.load ? { lift: TALL.person, near: 2, rank: 0, icons: [team.load.flag.design] } : null,
        });
      }
      if (this.shot) list.push({ at: this.shot.to, name: say.aim, kind: 'flag', label: { lift: TALL.mark, near: 0, rank: 0 } });
      for (const { flag, home: base, carrier, owner } of match.pieces) {
        if (base || carrier) continue;
        list.push({
          at: arena.middle(flag), name: flag.flight ? say.flying : say.loose, kind: 'flag', color: owner.nation.color, edge: true,
          label: { lift: TALL.flag, near: 2, rank: 1, icons: [flag.design] },
        });
      }
      return list;
    }

    /** Base com as bandeiras que estão de pé nela. A minha avisa quando tem alguém dentro. */
    baseSign(team) {
      const { match, me, raider, game, guard } = this, [x, z] = team.base, mine = team === me, alert = mine && raider;
      const kept = mine && guard.on && !team.lock ? LUA.text.match.kept(guard.rest) : '';
      return {
        at: [x, game.world.terrain.height(x, z), z],
        name: alert ? LUA.text.match.raided(raider.team.nation) : LUA.text.match.place(team.nation, mine, team.lock) + kept,
        kind: mine ? 'home' : 'base',
        edge: mine,
        color: alert ? RED : team.nation.color,
        label: {
          lift: TALL.base, near: match.ring + 3, rank: mine ? me.load || alert ? 0 : 2 : 3,
          icons: match.held(team).map(p => p.flag.design),
        },
      };
    }

    board(hud) {
      const { match, me } = this;
      hud.score(match.teams.map(t => ({
        name: t.nation.name, color: t.nation.color, me: t === me, flags: match.held(t).map(p => p.flag.design),
        load: t.load ? t.load.flag.design : null,
      })), match.goal);
      hud.locks(match.teams.map(t => match.sealed(t)));
    }

    // ---- quadro a quadro
    update(dt) {
      const { game, arena, match, home } = this, { world, mode, modeName } = game;
      arena.handled = modeName === 'walk' && mode.who === 'robot';
      home.design = game.design;
      if (world.knocked.length) this.radio('knocked', { once: true });
      arena.update(dt, LUA.tune.gravity);
      this.shot = home.body.preview();
      for (const e of match.events.splice(0)) NEWS[e.type](this, e);
      this.watch();
      this.sky(dt);
      if (!match.winner) return;
      this.curtain -= dt;
      if (this.curtain <= 0 && modeName !== 'finale' && !game.fading) game.fadeTo(() => game.go('finale'));
    }

    /** Alguém entrou na minha base: avisa uma vez por visita, se eu não estiver lá. De guarda, quem avisa é o Caramelo. */
    watch() {
      const { match, me, home, game, guard } = this;
      const inside = this.rivals.find(s => match.awake(s.team) && match.inside(s.body.pos, me));
      if (inside && !this.raider && match.score(me) && !match.inside(home.body.pos, me)) {
        if (guard.awake) this.radio('barking', { once: true });
        else game.audio.play('alarm');
      }
      this.raider = inside || null;
    }

    /** Avisa antes de escurecer, quando escurece e quando o Sol volta. */
    sky(dt) {
      const { eclipse, phase, match } = this, now = eclipse.phase;
      this.gloom = eclipse.dark ? this.gloom + dt : 0;
      this.phase = now;
      if (now === phase || match.winner) return;
      if (now === 'coming') this.radio('eclipseSoon', { urgent: true });
      if (now === 'total') {
        this.shout(LUA.text.match.eclipse, 'eclipse');
        this.radio('eclipseOn', { urgent: true, when: () => eclipse.dark });
      }
      if (now === 'going') this.radio('eclipseOff');
    }

    // ---- como quem joga fica sabendo
    /** @param {string} text @param {string} [sound] som de EFFECTS */
    shout(text, sound, seconds = 2.8) {
      this.game.hud.toast(text, seconds);
      if (sound) this.game.audio.play(sound);
    }

    radio(line, o) { this.game.radio.say(line, o); }
  }

  /** O que dizer de cada acontecimento de match.js. Do que não envolve quem joga, só o que decide a partida. */
  const NEWS = {
    base(c, { team }) {
      const { match, me } = c, say = LUA.text.match;
      if (team === me) {
        c.shout(say.founded, 'siteDone');
        c.radio(say.goal(match.goal), { urgent: true });
        c.radio('jeep', { once: true, when: () => c.garage.free });
      } else if (!me.base && match.pieces.length === 1) c.radio(say.first(team.nation), { when: () => !me.base });
    },
    take(c, { team, piece, from, air }) {
      const { me } = c, say = LUA.text.match;
      if (team === me) {
        c.shout(air ? say.snatched : piece.owner === me ? say.recovered : say.took(piece.owner.nation));
        c.radio('carry', { once: true, when: () => me.load });
      } else if (from === me) {
        c.shout(say.robbed(team.nation, piece.owner === me), 'alarm');
        c.radio('robbed', { once: true, when: () => piece.carrier && piece.carrier !== me });
      }
    },
    deliver(c, { team }) {
      const { match, me, home } = c, say = LUA.text.match, score = match.score(team);
      if (team === me) {
        c.shout(say.score(score, match.goal), 'point');
        if (match.lock) c.radio(say.locked(match.lock), { once: true });
        home.body.cheer();
      } else if (score === match.goal - 1 && score > 1) {
        c.game.audio.play('warning');
        c.radio(say.close(team.nation), { urgent: true });
      }
    },
    drop(c, { team }) { if (team === c.me) c.shout(LUA.text.match.dropped); },
    toss(c, { team, piece }) {
      const { me } = c, say = LUA.text.match;
      if (team === me) c.radio('javelin', { once: true });
      else if (piece.owner === me) c.shout(say.tossed(team.nation), 'alarm');
    },
    catch(c, { by, victim, piece, kept, dog }) {
      const { me } = c, say = LUA.text.match;
      if (by === me) c.shout(say.tackled(victim.nation, piece, kept, me, dog), 'tag');
      if (victim !== me) return;
      c.shout(say.floored(by.nation, piece, kept), 'tag');
      if (!piece) c.radio('trespass', { once: true, urgent: true });
      else if (kept) c.radio('chase', { once: true, urgent: true, when: () => piece.carrier === by });
    },
    jeep(c, { team }) { c.radio(team === c.me ? 'driving' : 'jeepRival', { once: true, when: () => c.garage.jeep.driver }); },
    push(c, { by, victim, piece, fell, ram }) {
      const { me, game: { camera } } = c, say = LUA.text.match;
      if (by !== me && victim !== me) return;
      camera.kick(!fell ? 0.025 : ram ? 0.07 : 0.045);
      if (!fell) return;
      if (ram) c.shout(by === me ? say.ran(victim.nation, piece) : say.runOver(by.nation, piece));
      else c.shout(by === me ? say.tackled(victim.nation, piece, false, me) : say.floored(by.nation, piece, false));
    },
    win(c, { team }) {
      c.curtain = CURTAIN;
      c.game.radio.clear();
      c.game.audio.play(team === c.me ? 'missionDone' : 'defeat');
    },
  };

  LUA.Contest = Contest;
})();
