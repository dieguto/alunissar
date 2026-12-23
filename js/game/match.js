// PROTOTYPE - NOT FOR PRODUCTION
// As regras do pique-bandeira, sem corpo, tela nem som: quem tem base, onde está cada bandeira, quem pode pegar
// quem e quem ganhou. O resto do jogo avisa o que aconteceu e lê o que saiu em `events`.
//
//   base { team } · take { team, piece, from, air } · deliver { team, piece } · drop { team, piece } · toss { team, piece }
//   catch { by, victim, piece, kept, dog } · push { by, victim, piece, fell, ram } · win { team } · jeep { team }
//
// A primeira bandeira que uma nação finca vira a base, com um círculo em volta. Cada bandeira de pé na base vale um
// ponto, a própria inclusive, e ganha quem juntar metade das nações mais uma. Dentro do próprio círculo ninguém é
// pego. Fora dele, quem leva bandeira pode ser pego por qualquer um; quem não leva só é pego dentro do círculo de
// outra nação, pelo dono. Quem é pego cai e perde a bandeira para quem pegou. Quem traz uma bandeira para casa tranca a
// base por um tempo: enquanto isso ninguém arranca nada dali, e o dono pode sair de novo sem montar guarda.
//
// Empurrar vale em qualquer lugar, até contra o dono dentro do próprio círculo, mas a bandeira de quem cai fica no chão:
// só o contato a passa de uma mão para a outra. Quem leva também pode arremessar: no ar e no chão ela é de quem pegar
// primeiro, e cair dentro de um círculo não é estar fincada nele.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  class Match {
    /** Bandeiras que é preciso ter na base para ganhar: metade das nações, mais uma. */
    static goal(nations) { return Math.floor(nations / 2) + 1; }

    /**
     * @param {{nations: object[], ring: number, gap: number, shield: number, lock: number}} o nations: na ordem, quem joga
     * é a primeira · ring: raio da base · gap: distância mínima entre bases · shield: s de folga depois de levantar ·
     * lock: s que a base fica trancada depois de cada bandeira trazida
     */
    constructor({ nations, ring, gap, shield, lock }) {
      Object.assign(this, { ring, gap, shield, lock, pieces: [], events: [], winner: null, clock: 0 });
      this.goal = Match.goal(nations.length);
      /**
       * base: [x, z] · load: bandeira que leva · at: onde está a pessoa, no mundo · out: já saiu da nave · down: está no
       * chão · safe: s de folga que restam · lock: s até a base destrancar · reeling: cambaleando ou dirigindo, sem mãos
       * para pegar ninguém
       */
      this.teams = nations.map((nation, index) => ({
        index, nation, base: null, load: null, at: [0, 0, 0], out: false, down: false, safe: 0, lock: 0, reeling: false,
        captures: 0, catches: 0, losses: 0,
      }));
    }

    tell(type, info) { this.events.push({ type, ...info }); }

    // ---- perguntas ------------------------------------------------------------------------------------------
    /** Bandeiras de pé na base de uma nação, a dela na frente. */
    held(team) {
      return this.pieces.filter(p => p.home === team).sort((a, b) => (b.owner === team) - (a.owner === team));
    }
    score(team) { return this.held(team).length; }

    /** O ponto está dentro do círculo desta nação? @param {number[]} p [x, y, z] */
    inside(p, team, margin = 0) {
      return !!team.base && Math.hypot(p[0] - team.base[0], p[2] - team.base[1]) <= this.ring + margin;
    }

    /** Quanto falta para uma base destrancar, de 1 a 0. */
    sealed(team) { return this.lock > 0 ? team.lock / this.lock : 0; }

    /** Dona do círculo em que o ponto está, ou null. */
    ringAt(p) { return this.teams.find(t => this.inside(p, t)) || null; }

    /** Já dá para uma base nascer neste ponto? */
    roomAt(p) {
      return this.teams.every(t => !t.base || Math.hypot(p[0] - t.base[0], p[2] - t.base[1]) >= this.gap);
    }

    /** O que impede de pegar esta bandeira: uma chave de LUA.text.match.deny, ou null se pode. */
    denyTake(team, piece) {
      if (!team.base) return 'noBase';
      if (team.load) return 'full';
      if (piece.home === team) return 'mine';
      if (piece.home && piece.home.lock > 0) return 'locked';
      return piece.carrier ? 'taken' : null;
    }

    /** Quem está em pé, fora da nave e sem folga: pode pegar e ser pego. */
    awake(team) { return team.out && !team.down && team.safe <= 0; }

    /**
     * x corre o risco de ser pego por y?
     * @param {boolean} [dog] é o robô de y que encosta: não importa como y está
     */
    risk(x, y, dog = false) {
      if (x === y || !this.awake(x) || !dog && (!this.awake(y) || y.reeling)) return false;
      if (this.inside(x.at, x)) return false;
      return !!x.load || this.inside(x.at, y);
    }

    /**
     * Dois se encostaram.
     * @param {object} a @param {object} b nações @param {number} lead maior que zero se foi `a` quem chegou com mais força
     * @returns {{by: object, victim: object}|null}
     */
    meet(a, b, lead) {
      const falls = this.risk(a, b), other = this.risk(b, a);
      if (!falls && !other) return null;
      const victim = falls && other ? lead > 0 ? b : a : falls ? a : b;
      return { by: victim === a ? b : a, victim };
    }

    // ---- acontecimentos -------------------------------------------------------------------------------------
    /** Desceu da nave. */
    leave(team) { team.out = true; }

    /** A primeira bandeira de uma nação ficou de pé: ali é a base. @returns {object} a peça */
    found(team, x, z) {
      const piece = { owner: team, home: team, carrier: null };
      team.base = [x, z];
      this.pieces.push(piece);
      this.tell('base', { team });
      return piece;
    }

    /** @param {boolean} [air] pegou em pleno voo? */
    take(team, piece, air = false) {
      const from = piece.home;
      piece.home = null;
      piece.carrier = team;
      team.load = piece;
      this.tell('take', { team, piece, from, air });
    }

    /** Fincou na própria base a que trazia, e a base tranca. */
    deliver(team) {
      const piece = team.load;
      team.load = piece.carrier = null;
      piece.home = team;
      team.lock = this.lock;
      team.captures++;
      this.tell('deliver', { team, piece });
      if (this.winner || this.score(team) < this.goal) return;
      this.winner = team;
      this.tell('win', { team });
    }

    /** O jato de uma nave derrubou uma que estava de pé: não vale mais ponto, e é de quem pegar primeiro. */
    topple(piece) { piece.home = null; }

    /** Largou no caminho: agora é de quem pegar primeiro. */
    drop(team) { this.part(team, 'drop'); }

    /** Arremessou. */
    toss(team) { this.part(team, 'toss'); }

    part(team, how) {
      const piece = team.load;
      if (!piece) return;
      team.load = piece.carrier = null;
      this.tell(how, { team, piece });
    }

    /**
     * Pegou. A bandeira troca de mãos; se quem pegou já leva uma, ou ainda não tem base, ela fica no chão.
     * @param {object} by @param {object} victim @param {boolean} [hands] false: foi o robô, que não carrega
     * @returns {boolean} a bandeira foi para as costas de quem pegou?
     */
    catch(by, victim, hands = true) {
      const piece = victim.load, kept = !!piece && hands && !by.load && !!by.base;
      victim.load = null;
      victim.down = true;
      by.catches++;
      if (piece) {
        victim.losses++;
        piece.carrier = kept ? by : null;
        if (kept) by.load = piece;
      }
      this.tell('catch', { by, victim, piece, kept, dog: !hands });
      return kept;
    }

    /**
     * Um empurrão acertou. Quem empurra abre mão da própria folga.
     * @param {boolean} fell a outra pessoa caiu? @param {boolean} [ram] foi com o jipe
     */
    push(by, victim, fell, ram = false) {
      const piece = fell ? victim.load : null;
      by.safe = 0;
      if (fell) {
        victim.down = true;
        by.catches++;
      }
      if (piece) {
        victim.load = piece.carrier = null;
        victim.losses++;
      }
      this.tell('push', { by, victim, piece, fell, ram });
    }

    /** Caiu sozinho. */
    fell(team) { team.down = true; }

    /** Ficou de pé outra vez. */
    rose(team) {
      team.down = false;
      team.safe = this.shield;
    }

    update(dt) {
      if (!this.winner) this.clock += dt;
      for (const t of this.teams) {
        t.safe = Math.max(0, t.safe - dt);
        t.lock = Math.max(0, t.lock - dt);
      }
    }
  }

  LUA.Match = Match;
})();
