// PROTOTYPE - NOT FOR PRODUCTION
// O pique-bandeira visto por quem joga: é dono da arena, traduz a tecla F em serviço, conta no rádio e no meio da tela
// o que aconteceu com ele, e diz o que aparece na bússola, no chão e no placar. As regras estão em match.js e os
// corpos em arena.js. Atende pelos mesmos nomes que Solo (ver solo.js).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const RING_SEEN = 260; // m: até onde o círculo de uma base é desenhado
  const CROWD = 45;      // m: gente mais perto que isto aparece na bússola
  const CURTAIN = 2.6;   // s entre a última bandeira e a cena final
  const RED = '#ff7657';
  const TALL = { base: 3.6, person: 2.5, flag: 1.2 }; // m: altura das etiquetas

  class Contest {
    /** @param {{game: LUA.Game, nations: number, landed?: boolean}} o nations: quantas disputam, com a de quem joga */
    constructor({ game, nations, landed = false }) {
      const { world, rng } = game;
      Object.assign(this, { game, calm: false, curtain: 0, raider: null });
      this.hints = { astronaut: LUA.text.hints.contest, robot: LUA.text.hints.tackler };
      this.arena = new LUA.Arena({ world, nations: CONFIG.nations.slice(0, nations), rng, landed });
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

    happened(e) { this.arena.happened(this.home, e); }
    planted() { this.game.mission.stats.flags++; }

    // ---- lugares
    visit() { }

    prompts(me) {
      const { arena, home, game } = this, { robot, ship } = game.world, say = LUA.text.match.keys, list = [];
      if (me.kind === 'robot') return list;
      const found = me.busy ? null : arena.chance(home);
      if (found && found.act && !arena.bar(home, found.act, found.piece)) list.push(['F', say[found.act](found.piece, this.me)]);
      if (robot.state === 'stowed' && ship.near(me.pos) && this.me.base) list.push(['R', say.dog]);
      return list;
    }

    marks(at) {
      const { match, me } = this;
      return match.teams.filter(t => t.base && Math.hypot(t.base[0] - at[0], t.base[1] - at[2]) < RING_SEEN).map(t => ({
        x: t.base[0], z: t.base[1], r: match.ring, kind: t === me && me.load ? 4 : 3,
        color: LUA.nationColor(t.nation, t === me ? 0.95 : 0.8),
      }));
    }

    signs() {
      const { match, arena, me, home } = this, spot = this.game.mode.focus(), list = [];
      for (const t of match.teams) if (t.base) list.push(this.baseSign(t));
      for (const { team, body } of arena.sides) {
        const far = Math.hypot(body.pos[0] - spot[0], body.pos[2] - spot[2]);
        if (team === me || !team.out || !team.load && far > CROWD) continue;
        list.push({
          at: body.pos, name: team.nation.name, kind: team.load ? 'carrier' : 'person', color: team.nation.color,
          edge: !!team.load,
          label: team.load ? { lift: TALL.person, near: 2, rank: 0, icons: [team.load.flag.design] } : null,
        });
      }
      for (const { flag, home: base, carrier, owner } of match.pieces) {
        if (base || carrier) continue;
        list.push({
          at: arena.middle(flag), name: LUA.text.match.loose, kind: 'flag', color: owner.nation.color, edge: true,
          label: { lift: TALL.flag, near: 2, rank: 1, icons: [flag.design] },
        });
      }
      return list;
    }

    /** Base com as bandeiras que estão de pé nela. A minha avisa quando tem alguém dentro. */
    baseSign(team) {
      const { match, me, raider, game } = this, [x, z] = team.base, mine = team === me, alert = mine && raider;
      return {
        at: [x, game.world.terrain.height(x, z), z],
        name: alert ? LUA.text.match.raided(raider.team.nation) : mine ? LUA.text.match.base : team.nation.name,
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
    }

    // ---- quadro a quadro
    update(dt) {
      const { game, arena, match, home } = this, { world, mode, modeName } = game;
      arena.dog = modeName === 'walk' && mode.who === 'robot' && world.robot.out ? world.robot : null;
      home.design = game.design;
      if (world.knocked.length) this.radio('knocked', { once: true });
      arena.update(dt, LUA.tune.gravity);
      for (const e of match.events.splice(0)) NEWS[e.type](this, e);
      this.watch();
      if (!match.winner) return;
      this.curtain -= dt;
      if (this.curtain <= 0 && modeName !== 'finale' && !game.fading) game.fadeTo(() => game.go('finale'));
    }

    /** Alguém entrou na minha base: avisa uma vez por visita, se eu não estiver lá. */
    watch() {
      const { match, me, home, game } = this;
      const inside = this.rivals.find(s => match.awake(s.team) && match.inside(s.body.pos, me));
      if (inside && !this.raider && match.score(me) && !match.inside(home.body.pos, me)) game.audio.play('alarm');
      this.raider = inside || null;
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
      } else if (!me.base && match.pieces.length === 1) c.radio(say.first(team.nation), { when: () => !me.base });
    },
    take(c, { team, piece, from }) {
      const { me } = c, say = LUA.text.match;
      if (team === me) {
        c.shout(piece.owner === me ? say.recovered : say.took(piece.owner.nation));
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
        c.radio('scored', { once: true });
        home.body.cheer();
      } else if (score === match.goal - 1 && score > 1) {
        c.game.audio.play('warning');
        c.radio(say.close(team.nation), { urgent: true });
      }
    },
    drop(c, { team }) { if (team === c.me) c.shout(LUA.text.match.dropped); },
    catch(c, { by, victim, piece, kept }) {
      const { me } = c, say = LUA.text.match;
      if (by === me) c.shout(say.tackled(victim.nation, piece, kept, me), 'tag');
      if (victim !== me) return;
      c.shout(say.floored(by.nation, piece, kept), 'tag');
      if (!piece) c.radio('trespass', { once: true, urgent: true });
      else if (kept) c.radio('chase', { once: true, urgent: true, when: () => piece.carrier === by });
    },
    win(c, { team }) {
      c.curtain = CURTAIN;
      c.game.radio.clear();
      c.game.audio.play(team === c.me ? 'missionDone' : 'defeat');
    },
  };

  LUA.Contest = Contest;
})();
