// PROTOTYPE - NOT FOR PRODUCTION
// As regras do jipe. Há um só, no meio da arena, e ele é de quem chegar primeiro. Anda 2,5 vezes mais depressa que quem
// corre e atropela quem estiver na frente, mas do banco não se finca, não se arranca nem se arremessa bandeira: para isso é
// preciso descer, e enquanto isso qualquer um leva o jipe.
//
// Quem dirige sai do banco à força de três jeitos: alguém que pode pegá-lo encosta no jipe, alguém o empurra, ou ele
// bate ou tomba. Quem encosta na frente de um jipe embalado não pega ninguém: é atropelado. Um atropelamento é uma batida de
// verdade: os dois dividem o impulso, e o jipe perde velocidade nela.
//
//   J = (1 + e) · m1·m2 / (m1 + m2) · velocidade com que se aproximam
//
// A frente funciona como o limpa-trilhos de uma locomotiva: o impulso sai em cunha, do meio do jipe para o lado em que a
// pessoa está. É isso que tira o corpo do caminho, porque um impulso reto o deixaria deitado na frente das rodas até o jipe
// frear. E como a linha dele passa pelo centro de massa, a batida freia o jipe sem o fazer rodar.
//
// Quem move o jipe é quem dirige (crew.js). Vazio, quem o move é este arquivo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp } = M;
  const PARK = { reach: 12, clear: 3.6, ship: 11, flag: 3.5, ring: 3 }; // m: até onde sai do meio, e o que fica longe dele
  const JET = { high: 30, near: 9 };     // m: uma nave descendo a menos que isso tira o jipe vazio de baixo dela
  const READY = { off: 0.42, turn: 0.8, speed: 1.7 }; // m, rad e m/s com que já dá para pular para o banco
  const PATIENCE = 5, GAIN = 2.4;        // s até desistir de chegar à porta, e 1/s da pressa de fechar a distância
  const TOUCH = 0.45;                    // m da beirada até o centro de quem ela já toca
  const ROLLING = 1.5;                   // m/s: mais depressa que isso ninguém sobe
  const ALARM = 3;                       // m do caminho do jipe em que quem está a pé se mexe
  const NOSE = 1.9;                      // m do meio do jipe até quem ele acerta de frente
  const HALF_LANE = 1.35;                // m para cada lado da linha do jipe em que ele pega o Caramelo
  const LOUD = 1;                        // m/s: batida mais fraca que isso não levanta pó nem faz barulho
  // o salto do Caramelo. time e least: s e m antes de o jipe encostar · room: m além da lateral que ainda são caminho dele
  const SHY = { time: 0.6, least: 0.6, room: 0.5, pace: 0.5, speed: 2.8, up: 1.3 };
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  /** O jipe como quem está a pé o vê: mais um corpo que vem vindo, com posição e velocidade. */
  class Menace {
    /** @param {LUA.Jeep} jeep */
    constructor(jeep) {
      Object.assign(this, { jeep, reach: NOSE, car: true });
    }

    get pos() { return this.jeep.pos; }
    get walker() { return { vel: this.jeep.rover.vel }; }
  }

  /** Ir até a porta e pular para o banco: um serviço, com o mesmo contrato de Chore. */
  class Boarding {
    /** @param {Garage} garage @param {object} side um lado da arena @param {-1|1} door */
    constructor(garage, side, door) {
      Object.assign(this, { garage, side, door, actor: side.body, flag: null, left: PATIENCE, over: false, why: null });
    }

    /** @returns {object|null} o comando do corpo neste quadro; null: acabou, e `why` diz o que impediu */
    update(dt) {
      const { garage, side, actor: a, door } = this, { jeep } = garage, w = a.walker, at = jeep.door(door);
      this.left -= dt;
      const why = garage.bar() || (this.left < 0 ? 'far' : null);
      if (why) return this.end(why);
      const dx = at[0] - a.pos[0], dz = at[2] - a.pos[2], far = Math.hypot(dx, dz) || 1e-6;
      const face = Math.atan2(a.pos[0] - jeep.pos[0], a.pos[2] - jeep.pos[2]), turn = Math.abs(M.angle(a.yaw, face));
      if (w.grounded && far < READY.off && turn < READY.turn && w.speed < READY.speed) {
        this.end(null);
        garage.claim(side, door);
        return null;
      }
      const k = clamp(far * GAIN / w.spec.walk, 0, 1) / far;
      return { move: [dx * k, dz * k], run: far > 3, jump: false, face: far < 1.2 ? face : undefined };
    }

    end(why) {
      this.over = true;
      this.why = why;
      return null;
    }
  }

  class Garage {
    /** @param {{arena: LUA.Arena, jeep: LUA.Jeep, on: boolean}} o on: nesta partida tem jipe */
    constructor({ arena, jeep, on }) {
      Object.assign(this, {
        arena, jeep, on, front: new Menace(jeep),
        /** Lado que dirigiu por último: é dele o atropelamento de um jipe que ficou andando sozinho. */
        last: null,
        /** s que ele está tombado sem ninguém. */
        over: 0,
      });
      if (on) this.park();
    }

    /** O lado que está no banco, ou null. */
    get driver() { return this.jeep.driver ? this.arena.sides.find(s => s.body === this.jeep.driver) || null : null; }
    /** Dá para subir nele agora? */
    get free() { return !this.bar(); }

    // ---- onde ele fica
    /** Estaciona no meio da arena, ou no lugar livre mais perto. De lado para quem joga, que chega pelo sul. */
    park() {
      const { arena: { world, center }, jeep } = this;
      jeep.park(...world.flattest(...center, PARK.reach, (x, z) => this.fits(x, z)), Math.PI / 2);
      this.over = 0;
    }

    fits(x, z) {
      const { world, match } = this.arena, near = (p, r) => Math.hypot(p[0] - x, p[1] - z) < r;
      return !world.fixed(x, z, PARK.clear).length
        && !world.ships.some(({ lander: { pos } }) => near([pos[0], pos[2]], PARK.ship))
        && !world.flags.some(f => near([f.foot[0], f.foot[2]], PARK.flag))
        && !match.teams.some(t => t.base && near(t.base, match.ring + PARK.ring));
    }

    /** Uma nave desce em cima dele: o jipe vazio vai para outro lugar antes que o jato chegue. */
    makeRoom() {
      const { jeep, arena: { world } } = this;
      const above = ({ lander: l }) => !l.landed && !l.crashed && l.altitude < JET.high && flat(l.pos, jeep.pos) < JET.near;
      if (!jeep.driver && world.ships.some(above)) this.park();
    }

    // ---- subir e descer
    /** O que impede de subir: uma chave de LUA.text.deny, ou null. */
    bar() {
      const { jeep } = this, { rover } = jeep;
      if (!jeep.out) return 'far';
      if (jeep.driver) return 'jeepTaken';
      return rover.tipped || rover.righting ? 'jeepOver' : jeep.speed > ROLLING ? 'jeepRolling' : null;
    }

    /** A porta mais perto deste corpo. @returns {-1|1} */
    nearest(body) { return this.jeep.local(body.pos)[0] < 0 ? -1 : 1; }

    /** m deste corpo até a porta mais perto dele. */
    reach(body) { return flat(this.jeep.door(this.nearest(body)), body.pos); }

    /**
     * O que a tecla do jipe faz agora para este lado.
     * @returns {'leave'|'board'|'right'|null}
     */
    offer({ body, team }) {
      if (body.ride) return body.ride.seated ? 'leave' : null;
      const { jeep } = this;
      if (!jeep.out || !team.out || body.busy || jeep.driver || this.reach(body) > LUA.tune.jeep_reach) return null;
      if (jeep.rover.righting) return null;
      return jeep.rover.tipped ? 'right' : this.free ? 'board' : null;
    }

    /** Manda este lado ir até a porta e subir. @returns {Boarding} */
    board(side) { return new Boarding(this, side, this.nearest(side.body)); }

    /** O banco é dele. */
    claim(side, door) {
      const { jeep } = this;
      side.body.climbIn(jeep, door);
      jeep.object.team = LUA.nationLook(side.crew.nation, 'jeep');
      this.last = side;
      this.arena.match.tell('jeep', { team: side.team });
    }

    /** Desce pela própria porta ou, se ela der numa pedra, pela outra. */
    leave({ body }) {
      const own = body.ride.side, clear = side => {
        const [x, , z] = this.jeep.door(side), { radius } = body.walker.spec;
        return !this.arena.world.solids(x, z, radius, body).some(o => !o.jeep && Math.hypot(o.x - x, o.z - z) < o.r + radius);
      };
      body.climbOut(clear(own) || !clear(-own) ? own : -own);
    }

    /** Alguém ao lado do jipe tombado o põe de pé. */
    right({ body }) {
      body.shove();
      this.jeep.rover.right(LUA.tune.jeep_right);
    }

    /** Fim de partida: quem dirigia desce. */
    close() {
      const { driver } = this;
      if (driver && !driver.body.ride.leaving) this.leave(driver);
    }

    // ---- quadro a quadro
    /** Depois de mover todo mundo, e antes de conferir quem encostou em quem. */
    update(dt, gravity) {
      const { jeep } = this;
      if (!jeep.out) return;
      if (!jeep.driver) {
        this.makeRoom();
        jeep.step(dt, LUA.Rover.HOLD, gravity);
      }
      this.upend(dt);
      this.shoo();
      if (this.arena.match.winner) return;
      this.buck();
      this.ram();
      this.sweep();
    }

    /** Tombado e sozinho por um tempo, ele se desvira: ninguém fica sem jipe a partida inteira. */
    upend(dt) {
      const { rover } = this.jeep;
      this.over = rover.tipped && !this.jeep.driver && !rover.righting ? this.over + dt : 0;
      if (this.over > LUA.tune.jeep_wait) rover.right(LUA.tune.jeep_right);
    }

    /** Tombou, ou bateu forte em pedra, nave ou mastro: quem dirige sai voando com a velocidade que o jipe tinha. */
    buck() {
      const { rover, driver, before } = this.jeep;
      if (!driver) return;
      if (rover.tipped) {
        driver.fall({ vel: V.add(rover.vel, [rover.up[0] * 1.6, 0, rover.up[2] * 1.6]), spin: V.mul(rover.spin, 0.5), why: 'jeep' });
      } else if (rover.hits.some(h => h.rock && h.speed > LUA.tune.jeep_buck)) {
        const over = V.cross([0, 1, 0], V.norm([before[0], 1e-6, before[2]])); // de cabeça por cima do painel
        driver.fall({ vel: before, spin: V.mul(over, 1.8), why: 'jeep' });
      }
    }

    /** m/s com que esta beirada do jipe vai para cima de quem está ao lado dela. Correr contra o jipe não conta. */
    bearing({ way, arm }) { return V.dot(this.jeep.rover.at(arm), way); }

    /**
     * Quem está na frente do jipe embalado vai ao chão, e quem já estava nele sai do caminho. A folga de quem acabou de se
     * levantar não muda nada aqui: ela é um trato entre as pessoas, e o jipe não tem como cumprir.
     */
    ram() {
      const { arena: { sides, home, world: { robot } }, jeep, last: by } = this;
      if (!by) return;
      for (const { team, body } of sides) {
        if (!team.out || body.ride) continue;
        if (!body.fallen) {
          if (this.reaches(body)) this.hit(by, body);
        } else if (jeep.rushing && jeep.covers(body)) this.strike(body);
      }
      if (robot.out && (by !== home || robot.daze) && this.reaches(robot)) this.strike(robot);
    }

    /** A beirada do jipe chega neste corpo com velocidade para derrubar? */
    reaches({ pos }) {
      const edge = this.jeep.toward(pos);
      return !!edge && edge.far < TOUCH && this.bearing(edge) >= LUA.tune.jeep_hit;
    }

    /** O Caramelo sai da frente num salto, para o lado em que está. De guarda, só não larga o posto pelo jipe dos outros. */
    shoo() {
      const { arena: { world: { robot }, guard, handled, home }, jeep, last } = this;
      if (!robot.out || robot.daze || robot.busy || handled || !robot.walker.grounded || guard.on && last !== home) return;
      const edge = jeep.toward(robot.pos), pace = edge ? this.bearing(edge) : 0, { rover: { vel }, pos, speed } = jeep;
      if (Math.min(pace, speed) < SHY.pace || edge.far > Math.max(SHY.least, pace * SHY.time)) return;
      const [x, , z] = V.sub(robot.pos, pos), side = (x * vel[2] - z * vel[0]) / speed; // m para um lado da linha dele
      if (Math.abs(side) > HALF_LANE + SHY.room) return;
      robot.spring(V.mul([vel[2], 0, -vel[0]], (side < 0 ? -1 : 1) / speed), SHY.speed, SHY.up);
    }

    hit(by, foe) {
      const { arena } = this, victim = arena.sides.find(s => s.body === foe), fell = this.strike(foe);
      if (victim === by || fell === null) return;
      arena.match.push(by.team, victim.team, fell, true);
      if (fell && by.brain) by.brain.floored(victim);
    }

    /** Para onde a frente joga este corpo: do meio do jipe para ele, a pelo menos `jeep_wedge` graus do rumo do jipe. */
    aside({ pos: [x, , z] }) {
      const { pos, rover: { vel } } = this.jeep, go = Math.atan2(vel[0], vel[2]);
      const off = M.angle(go, Math.atan2(x - pos[0], z - pos[2])), least = LUA.tune.jeep_wedge * M.DEG;
      const to = go + (off < 0 ? Math.min(off, -least) : Math.max(off, least));
      return [Math.sin(to), 0, Math.cos(to)];
    }

    /**
     * A batida: o jipe perde a velocidade que dá.
     * @returns {boolean|null} o outro foi ao chão? null: já estavam se afastando, e não houve batida
     */
    strike(foe) {
      const { rover, driver, pos } = this.jeep, T = LUA.tune, way = this.aside(foe);
      const closing = V.dot(V.sub(rover.vel, foe.walker.vel), way);
      if (closing <= 0) return null;
      const m1 = T.jeep_mass + (driver ? T.body_mass : 0), m2 = foe.walker.spec.mass;
      const j = (1 + T.push_bounce) * m1 * m2 / (m1 + m2) * closing;
      rover.vel = V.mad(rover.vel, way, -j / m1);
      if (closing > LOUD) this.arena.world.fx.shove(foe.pos, pos, true);
      return foe.pushed(V.mul(way, j / m2), closing * T.jeep_lift);
    }

    /** Uma bandeira caída não fica escondida embaixo do jipe parado: ele a empurra para o lado. */
    sweep() {
      const { jeep, arena } = this;
      if (jeep.speed > 0.3) return;
      for (const { flag, carrier } of arena.match.pieces) {
        if (carrier || !flag.fall || flag.held || flag.flight) continue;
        const middle = arena.middle(flag), edge = jeep.toward(middle), side = jeep.local(middle)[0] < 0 ? -1 : 1;
        if (edge && edge.far === 0) flag.drop(jeep.door(side), jeep.rover.dir([side, 0, 0]));
      }
    }

    // ---- o jipe no caminho dos outros
    /** Os dois se encostam? Vale quando um deles está no jipe: encostar no jipe é encostar em quem dirige, se ele não vem embalado. */
    meets(a, b) {
      const [rider, other] = a.ride ? [a, b] : [b, a], edge = !other.ride && rider.ride.jeep.toward(other.pos);
      return !!edge && edge.far < TOUCH && this.bearing(edge) < LUA.tune.jeep_hit;
    }

    /** O jipe parado, para quem corre desviar dele: dois círculos, que deixam a porta livre. */
    blocks(p, reach) {
      const { jeep } = this;
      if (!jeep.out || jeep.speed > 1 || flat(jeep.pos, p) > reach + 2) return [];
      return [-0.8, 0.8].map(z => {
        const at = jeep.rover.point([0, 0.4, z]);
        return { x: at[0], z: at[2], r: 0.72 };
      });
    }

    /**
     * O jipe, se vem para cima deste corpo depressa o bastante para derrubá-lo.
     * @param {object} body @param {number} notice s antes de ele passar em que este corpo o percebe
     * @returns {Menace|null}
     */
    menace(body, notice) {
      const { jeep } = this, { speed, pos, rover: { vel } } = jeep;
      if (!jeep.out || jeep.driver === body || speed < LUA.tune.jeep_hit) return null;
      const dx = body.pos[0] - pos[0], dz = body.pos[2] - pos[2];
      const ahead = (dx * vel[0] + dz * vel[2]) / speed, aside = Math.abs(dx * vel[2] - dz * vel[0]) / speed;
      return ahead > 0 && ahead < speed * notice && aside < ALARM ? this.front : null;
    }

    /** O que quem dirige não pode acertar. @param {number[]} p @param {number} reach m */
    hazards(p, reach) {
      const { arena: { world }, jeep: { rover } } = this, top = p[1] + 1.9;
      const list = [...world.fixed(p[0], p[2], reach).filter(s => !rover.climbs(s)), ...world.hulls(p[0], p[2], reach + 6)];
      return [...list.filter(s => s.y - s.r < top), ...world.poles(p[0], p[2], reach)];
    }
  }

  LUA.Garage = Garage;
})();
