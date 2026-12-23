// PROTOTYPE - NOT FOR PRODUCTION
// Um adversário e o jipe: quando compensa ir buscá-lo, aonde levá-lo e a hora de descer. A conta é de segundos: correr até a
// porta, subir, dirigir e andar o resto, contra ir a pé. A primeira viagem quase nunca se paga, porque o jipe raramente está
// no caminho; ele aceita perder um pouco nela para ficar com o jipe nas próximas. Quem pisa nos pedais é drive.js, e quem
// escolhe o plano, rival.js.
//
// O nível de dificuldade só muda a chance de ele se lembrar do jipe: ao volante, todos dirigem igual.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const HOPE = { most: 7, firm: 4 };     // s que ele aceita perder agora para ficar com o jipe, e s a mais se já está a caminho
  const TRIP = { least: 25, near: 12 };  // m de viagem que justificam subir, e m do destino em que nem vale dar a partida
  const HOP = 1.4;                       // s de subir, e outro tanto para descer e pegar o passo
  const AROUND = 3;                      // s para dar a volta, se o jipe está de costas para o destino
  const SWERVE = 0.5;                    // parte do embalo errado que custa tempo: o resto se gasta já fazendo a curva
  const RETURN = 0.5;                    // quanto pesa poupar também a volta: até lá alguém pode ter levado o jipe
  const STOP = { flag: 3.4, base: 4.4 }; // m do destino em que ele desce
  // atrás de alguém. top: m/s, menos que o máximo porque a curva precisa fechar atrás de quem desvia · pace: m/s com que conta
  // chegar lá · lead: s que olha à frente
  const HUNT = { top: 7.5, pace: 6.5, lead: 2.5 };
  const NEARER = 3;                      // m: outro que também vai ao jipe e está esse tanto mais perto chega antes
  const HERO = 6;                        // m da porta: quem joga, estando mais perto que isto, parece que vai subir
  const DOOR = 2.6;                      // m da porta em que ele para de correr e sobe
  const PATIENCE = { times: 2, plus: 6 };  // vezes o tempo previsto, e s a mais: passou disso, desiste
  const STOPPED = 1.2;                   // m/s: já dá para descer
  const STILL = { move: [0, 0], run: false, jump: false };
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  class Chauffeur {
    /** @param {LUA.Rival} brain */
    constructor(brain) {
      const { garage } = brain.arena;
      Object.assign(this, {
        brain, garage, jeep: garage.jeep,
        /** Neste plano ele se lembrou do jipe. */
        keen: false,
        /** Está indo a pé até o jipe. */
        fetching: false,
        boarding: null, driver: null, left: 0,
      });
    }

    /** Plano novo: sorteia de novo. Quem foi o último a dirigir sempre se lembra. */
    replan() {
      const { brain: { rng, level, side }, garage } = this;
      this.drop();
      this.keen = garage.on && (garage.last === side || rng.chance(level.drive));
    }

    /** Larga o que estava fazendo com o jipe: caiu, ou mudou de ideia. */
    drop() {
      this.fetching = false;
      this.boarding = this.driver = null;
    }

    // ---- contas
    /** m/s com que conta para interceptar alguém. */
    get speed() { return HUNT.pace; }

    /** s até um ponto do mundo do jeito que ele vai agora: a pé ou, se está no jipe ou indo buscá-lo, de jipe. */
    time(to) {
      const { brain: { body, cruise } } = this, foot = flat(body.pos, to) / cruise;
      return body.ride || this.fetching ? Math.min(foot, this.byJeep(to)) : foot;
    }

    /** s daqui até lá de jipe, com o caminho até a porta. */
    byJeep(to) {
      const { brain: { body, cruise }, garage, jeep: { rover, pos } } = this;
      const walk = body.ride ? 0 : garage.reach(body) / cruise + HOP;
      return walk + this.leg(pos, to, rover.yaw, body.ride ? Math.max(rover.pace, 0) : 0);
    }

    /**
     * s de jipe de um ponto a outro, saindo virado para `yaw` a `speed` m/s, até estar de pé ao lado dele. Do embalo só
     * aproveita o que aponta para lá: o resto ele tem de frear.
     */
    leg(from, to, yaw, speed = 0) {
      const turn = Math.abs(M.angle(yaw, Math.atan2(from[0] - to[0], from[2] - to[2]))), kept = speed * Math.max(0, Math.cos(turn));
      return LUA.Driver.time(flat(from, to), kept) + SWERVE * (speed - kept) / LUA.Driver.hold
        + AROUND * turn / Math.PI + HOP;
    }

    /** Quantos segundos o jipe poupa neste plano. Quem vai roubar conta também com a volta para casa. */
    gain(to) {
      const { brain: { body, team, cruise, plan }, jeep } = this, loaded = cruise * LUA.tune.carry_pace;
      const there = flat(body.pos, to) / (team.load ? loaded : cruise) - this.byJeep(to);
      if (team.load || plan.kind === 'guard') return there;
      const home = [team.base[0], 0, team.base[1]], yaw = Math.atan2(jeep.pos[0] - to[0], jeep.pos[2] - to[2]);
      return there + RETURN * Math.max(0, flat(to, home) / loaded - HOP - this.leg(to, home, yaw));
    }

    /** Alguém que também vai ao jipe chega antes? */
    beaten() {
      const { brain: { arena, side, body, match }, garage } = this, mine = garage.reach(body);
      return arena.sides.some(o => {
        if (o === side || !match.awake(o.team) || o.body.busy) return false;
        const far = garage.reach(o.body);
        return far < mine - NEARER && (o.brain ? o.brain.wheels.fetching : far < HERO);
      });
    }

    /**
     * Aonde o plano leva o jipe.
     * @returns {{at: number[], stop?: number, rush?: boolean, top?: number}|null} at: ponto do mundo · stop: m dali em que ele
     * desce · rush: passa por cima, a no máximo `top` m/s · null: não é caso de jipe
     */
    goal() {
      const { brain, jeep: { pos } } = this, { arena, team, plan: { kind, piece, prey } } = brain;
      if (kind === 'steal' || kind === 'fetch') return { at: arena.where(piece), stop: STOP.flag };
      if (kind === 'deliver' || kind === 'guard') return team.base && { at: [team.base[0], 0, team.base[1]], stop: STOP.base };
      const seen = prey && brain.track(prey.body);
      if (!seen) return null;
      const { pos: p, vel } = seen, t = LUA.leadTime([pos[0], pos[2]], this.speed, [p[0], p[2]], [vel[0], vel[2]]);
      const lead = Math.min(t, HUNT.lead);
      return { at: [p[0] + vel[0] * lead, 0, p[2] + vel[2] * lead], rush: true, top: HUNT.top };
    }

    // ---- quadro a quadro
    /** @returns {object|null} o comando do corpo, ou null se este quadro é a pé */
    command(dt) {
      const { brain, garage } = this, { body, side } = brain, { ride } = body;
      if (ride) return ride.seated && !ride.leaving ? this.drive(dt) : STILL;
      if (this.boarding) return this.board(dt);
      if (!this.seek(dt)) return null;
      const near = garage.nearest(body), [x, , z] = this.jeep.door(near);
      if (garage.reach(body) > DOOR) return brain.run([x, z], { shy: true });
      this.boarding = garage.board(side);
      return this.board(dt);
    }

    /** Vale a pena ir até o jipe agora? */
    seek(dt) {
      const { brain, garage, jeep } = this, to = this.keen && garage.free && !brain.match.winner ? this.goal() : null;
      const good = !!to && !to.rush && flat(jeep.pos, to.at) > TRIP.least && !this.beaten()
        && this.gain(to.at) > -HOPE.most - (this.fetching ? HOPE.firm : 0);
      if (good && !this.fetching) this.left = this.allow(garage.reach(brain.body) / brain.cruise);
      this.fetching = good;
      this.left -= dt;
      if (good && this.left < 0) this.keen = this.fetching = false;
      return this.fetching;
    }

    /** Tempo que ele dá a uma viagem prevista para durar tanto. */
    allow(time) { return PATIENCE.times * time + PATIENCE.plus; }

    board(dt) {
      const order = this.boarding.update(dt);
      if (order) return order;
      if (this.boarding.why) this.keen = false; // outro subiu, ou a porta não deu
      this.boarding = null;
      this.fetching = false;
      return STILL;
    }

    /** Ao volante. Chegou, demorou demais, ou o destino novo é ali do lado: freia, desce, e neste plano não sobe mais. */
    drive(dt) {
      const { brain: { side, match }, garage, jeep } = this, to = match.winner ? null : this.goal();
      if (to && !this.driver) {
        this.driver = new LUA.Driver(jeep.rover, (p, reach) => garage.hazards(p, reach));
        this.left = to.rush || flat(jeep.pos, to.at) > TRIP.near ? this.allow(this.byJeep(to.at)) : 0;
      }
      this.left -= dt;
      const wheel = to && this.left > 0 ? this.driver.drive(dt, [to.at[0], to.at[2]], to) : LUA.Rover.HOLD;
      if (wheel === LUA.Rover.HOLD && jeep.speed < STOPPED) {
        this.keen = false;
        garage.leave(side);
      }
      return { ...STILL, wheel };
    }
  }

  LUA.Chauffeur = Chauffeur;
})();
