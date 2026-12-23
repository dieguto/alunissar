// PROTOTYPE - NOT FOR PRODUCTION
// Caramelo de guarda. Com uma tecla ele fica na base enquanto o dono sai: senta ao lado das bandeiras, late quando entra
// alguém e corre atrás de quem for embora com uma. Ele derruba, mas não carrega: a bandeira fica no chão, para quem
// chegar primeiro. Cada investida gasta a bateria, e até ela encher ele só late. Assim ele ganha tempo para o dono
// voltar, e não joga no lugar dele.
//
// Decide o que o corpo do robô faz (`order`); quem move o corpo é o modo em curso, e quem confere o encontrão é a arena.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const { TAU, clamp } = LUA.math;
  // m do centro da base até onde ele senta, m livres em volta dele, lugares que experimenta e m que já contam como lá
  const POST = { away: 3, room: 1.3, spots: 8, near: 0.5 };
  const NOSE = 5;                        // m para fora do círculo em que ele percebe alguém
  const BARK = { every: 4, most: 3 };    // s entre dois latidos, e quantos por visita
  const GLANCE = 0.12, SIGHT = 8;        // s entre duas olhadas no caminho e m à frente
  const LEAD = 2;                        // s à frente do ladrão em que ele mira, no máximo
  const reach = (p, at) => Math.hypot(p[0] - at[0], p[2] - at[1]);

  class Guard {
    /** @param {{arena: LUA.Arena, robot: LUA.Robot}} o */
    constructor({ arena, robot }) {
      Object.assign(this, {
        arena, robot, on: false, used: false, post: null, turn: 0, glance: 0, hush: 0, barks: 0,
        /** Bateria para a próxima investida, de 0 a 1. */
        charge: 1,
        /** Lado que ele está perseguindo, e o que entrou na base. */
        prey: null, raider: null,
      });
    }

    get team() { return this.arena.home.team; }
    get awake() { return this.on && this.robot.out && !this.robot.daze; }
    /** De guarda, em pé e com bateria: quem pegar uma bandeira daqui vai ter que passar por ele. */
    get ready() { return this.awake && this.charge === 1; }
    /** s até ter bateria de novo. */
    get rest() { return (1 - this.charge) * LUA.tune.guard_charge; }

    /** Manda ficar, ou voltar para junto do dono. @returns {string|null} o que impede, uma chave de LUA.text.deny */
    toggle() {
      if (!this.team.base) return 'noBase';
      this.on = !this.on;
      this.used = true;
      this.post = this.on ? this.settle() : null;
      this.prey = this.raider = null;
      return null;
    }

    /** Um lugar livre ao lado das bandeiras, do lado de onde os outros vêm. @returns {number[]} [x, z] */
    settle() {
      const { arena, team: { base } } = this, { world } = arena, [x, z] = arena.outward(base), ahead = Math.atan2(-z, -x);
      const spots = Array.from({ length: POST.spots }, (_, i) => {
        const a = ahead + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * TAU / POST.spots;
        return [base[0] + POST.away * Math.cos(a), base[1] + POST.away * Math.sin(a)];
      });
      const free = at => !world.fixed(...at, 1).length && !world.flags.some(f => f.standing && reach(f.foot, at) < POST.room);
      return spots.find(free) || spots[0];
    }

    /** Derrubou alguém: a bateria acabou. */
    bit() {
      this.charge = 0;
      this.prey = null;
    }

    /** Uma vez por quadro, depois que os corpos se moveram. */
    update(dt) {
      this.charge = Math.min(1, this.charge + dt / LUA.tune.guard_charge);
      this.prey = this.ready ? this.thief() : null;
      this.raider = this.awake ? this.arena.sides.find(s => this.smells(s)) || null : null;
      this.warn(dt);
    }

    /** Alguém de outra nação, em pé, dentro do círculo ou quase? */
    smells({ team, body }) {
      const { match } = this.arena;
      return team !== this.team && match.awake(team) && match.inside(body.pos, this.team, NOSE);
    }

    /** Quem está levando uma bandeira daqui. Depois de escolhido, só escapa indo longe, caindo ou jogando a bandeira. */
    thief() {
      const { arena: { match, sides }, team, prey } = this;
      const runs = s => s.team.load && match.risk(s.team, team, true) && reach(s.body.pos, team.base) < LUA.tune.guard_range;
      return prey && runs(prey) ? prey : sides.find(s => runs(s) && this.smells(s)) || null;
    }

    warn(dt) {
      this.hush = Math.max(0, this.hush - dt);
      if (!this.raider && !this.hush) this.barks = 0;
      if (!this.raider || this.hush || this.barks >= BARK.most) return;
      this.robot.bark();
      this.barks++;
      this.hush = BARK.every;
    }

    // ---- o corpo ----------------------------------------------------------------------------------------------
    /** O comando do robô neste quadro. */
    order(dt) {
      const { robot, prey, raider, post, team: { base } } = this;
      this.glance -= dt;
      if (prey) return this.go(this.ahead(prey.body), { run: true, prey: prey.body });
      const far = reach(robot.pos, post);
      if (far > POST.near) return this.go(post, { run: far > 4 });
      if (raider) robot.idle = 0; // levanta
      const [x, z] = raider ? [raider.body.pos[0], raider.body.pos[2]] : [2 * post[0] - base[0], 2 * post[1] - base[1]];
      return { ...LUA.still, face: Math.atan2(robot.pos[0] - x, robot.pos[2] - z) };
    }

    /** Onde o ladrão vai estar quando ele chegar. */
    ahead({ pos, walker: { vel } }) {
      const { robot } = this, at = [pos[0], pos[2]];
      const t = Math.min(LEAD, LUA.leadTime([robot.pos[0], robot.pos[2]], robot.walker.spec.run, at, [vel[0], vel[2]]));
      return [at[0] + vel[0] * t, at[1] + vel[2] * t];
    }

    /** Um quadro de caminho até um ponto, desviando de pedra, nave e gente parada. */
    go([x, z], { run, prey = null }) {
      const { robot, arena } = this, p = robot.pos, dx = x - p[0], dz = z - p[2], far = Math.hypot(dx, dz) || 1e-6;
      const want = [dx / far, dz / far];
      if (this.glance <= 0) {
        this.glance = GLANCE;
        ({ turn: this.turn } = LUA.steer({
          at: [p[0], p[2]], want, reach: Math.min(SIGHT, far), radius: robot.walker.spec.radius,
          blocks: arena.blocks(p, SIGHT, [robot, prey]), last: this.turn,
        }));
      }
      const c = Math.cos(this.turn), s = Math.sin(this.turn), k = run ? 1 : clamp(far, 0.35, 1);
      return { move: [(want[0] * c - want[1] * s) * k, (want[0] * s + want[1] * c) * k], run, jump: false };
    }
  }

  LUA.Guard = Guard;
})();
