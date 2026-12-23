// PROTOTYPE - NOT FOR PRODUCTION
// O voo de uma bandeira arremessada, resolvido inteiro no instante em que ela sai da mão. Sem ar nada muda no caminho:
// o centro de massa faz uma parábola e o mastro gira sempre na mesma velocidade. O braço dá esse giro na medida certa:
// ele sai como um dardo, com o pé na frente, e chega quase de pé, que é o que o faz cravar no pó.
//
// Por isso a marca que quem mira vê no chão não é um palpite: ela e o voo são a mesma conta. Se houver uma pedra ou uma
// nave no caminho, a bandeira bate, volta com pouca força e cai deitada.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { DEG, sat } = M;

  const MIDDLE = 1.1;                     // m do pé do mastro ao centro de massa, que é onde a mão segura
  const RISE = 45 * DEG, LEAN = 12 * DEG; // o rumo da saída acima do horizonte, e o topo inclinado para trás na chegada
  const STEP = 0.1, LONGEST = 40;         // s entre duas olhadas no chão, e o voo mais comprido que se procura
  // procura de obstáculos: s de voo até começar, s entre duas olhadas, m que o mastro alcança em volta do centro de massa e
  // quantas batidas se contam até ele chegar ao chão
  const HIT = { from: 0.15, step: 0.04, reach: 1.6, most: 8 };
  // o que sobra de uma batida: fração que volta, fração do resto, m/s que afastam no mínimo e rad de inclinação na queda
  const BACK = { bounce: 0.3, keep: 0.5, least: 1.2, lean: 0.7 };

  class Toss {
    static get MIDDLE() { return MIDDLE; }

    /** Velocidade que o braço dá. @param {number} yaw rumo @param {number} speed m/s */
    static push(yaw, speed) { return V.mul(Q.rotate(Q.y(yaw), [0, Math.sin(RISE), -Math.cos(RISE)]), speed); }

    /** Rotação do mastro com o pé para a frente, apontado `rise` radianos acima do horizonte. */
    static dart(yaw, rise = RISE) { return Q.mul(Q.y(yaw), Q.x(Math.PI / 2 + rise)); }

    /** Do centro de massa à ponta que entra no chão. @param {number[]} q rotação do mastro */
    static tip(q) { return Q.rotate(q, [0, -LUA.Flag.POLE.buried - MIDDLE, 0]); }

    /**
     * @param {{from: number[], vel: number[], yaw: number, ground: (x: number, z: number) => number, walls?: (x: number,
     * z: number, r: number) => Array<{x: number, y: number, z: number, r: number}>, gravity?: number}} o
     *   from e vel: o centro de massa ao sair da mão · yaw: rumo para onde o braço aponta · walls: pedras e naves a até r m
     */
    constructor({ from, vel, yaw, ground, walls = () => [], gravity = LUA.tune.gravity }) {
      Object.assign(this, { yaw, ground, gravity, t: 0, legs: [], stuck: true, way: null, angle: BACK.lean });
      /** O quanto quem cravou fica fora do prumo. */
      this.lean = Q.chain(Q.y(yaw), Q.x(LEAN), Q.y(-yaw));
      this.add(this.leg(from, vel, Toss.dart(yaw), Q.mul(Q.y(yaw), Q.x(LEAN))));
      for (let hit, i = 0; i < HIT.most && (hit = this.collide(walls)); i++) this.bounce(hit);
    }

    /** Mais um trecho. Daqui saem a duração do voo (s) e o lugar do chão em que o pé do mastro fica. */
    add(leg) {
      this.legs.push(leg);
      this.time = this.legs.reduce((s, l) => s + l.end, 0);
      const tip = V.add(this.center(leg, leg.end), Toss.tip(leg.q1));
      this.to = [tip[0], this.ground(tip[0], tip[2]), tip[2]];
    }

    get last() { return this.legs[this.legs.length - 1]; }

    /** Um trecho sem tocar em nada, até a ponta do mastro chegar ao chão com a rotação `q1`. */
    leg(com, vel, q0, q1) {
      const leg = { com, vel, q0, q1, time: 0, end: 0 }, arm = Toss.tip(q1);
      const above = t => {
        const p = V.add(this.center(leg, t), arm);
        return p[1] - this.ground(p[0], p[2]);
      };
      let a = 0;
      while (a < LONGEST && above(a + STEP) > 0) a += STEP;
      let b = a + STEP;
      for (let i = 0; i < 20; i++) {
        const m = (a + b) / 2;
        if (above(m) > 0) a = m; else b = m;
      }
      leg.time = leg.end = b;
      return leg;
    }

    center({ com, vel }, t) {
      return [com[0] + vel[0] * t, com[1] + vel[1] * t - this.gravity * t * t / 2, com[2] + vel[2] * t];
    }

    speed({ vel }, t) { return [vel[0], vel[1] - this.gravity * t, vel[2]]; }

    /** Pé e rotação do mastro a `t` segundos do começo do trecho. */
    pose(leg, t) {
      const q = Q.slerp(leg.q0, leg.q1, t / leg.time);
      return { pos: V.sub(this.center(leg, t), Q.rotate(q, [0, MIDDLE, 0])), q };
    }

    /** Pé e rotação do mastro a `t` segundos da mão. @returns {{pos: number[], q: number[]}} */
    at(t) {
      let left = Math.min(t, this.time), i = 0;
      while (i < this.legs.length - 1 && left > this.legs[i].end) left -= this.legs[i++].end;
      return this.pose(this.legs[i], left);
    }

    /** Do ponto `p` ao mastro, na pose dada: { off, n }. n: para onde o mastro está em relação a `p`. */
    static gap(p, { pos, q }) {
      const { buried, top } = LUA.Flag.POLE, foot = V.add(pos, Q.rotate(q, [0, -buried, 0])), axis = Q.rotate(q, [0, 1, 0]);
      const long = top + buried, d = V.sub(V.mad(foot, axis, sat(V.dot(V.sub(p, foot), axis) / long) * long), p);
      return { off: V.len(d), n: V.norm(d) };
    }

    /** Primeira pedra ou casco que o mastro acerta. @returns {{t: number, n: number[]}|null} n: para fora do obstáculo */
    collide(walls) {
      const leg = this.last, a = leg.com, b = this.center(leg, leg.time), d = [b[0] - a[0], b[2] - a[2]], far = Math.hypot(...d);
      const beside = s => { // m de lado entre o obstáculo e a sombra do voo no chão
        const k = far > 1e-6 ? sat(((s.x - a[0]) * d[0] + (s.z - a[2]) * d[1]) / (far * far)) : 0;
        return Math.hypot(s.x - a[0] - d[0] * k, s.z - a[2] - d[1] * k);
      };
      const near = walls((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, far / 2 + HIT.reach).filter(s => beside(s) < s.r + HIT.reach);
      if (!near.length) return null;
      const touch = (s, t) => {
        const { off, n } = Toss.gap([s.x, s.y, s.z], this.pose(leg, t));
        return off < s.r && V.dot(n, this.speed(leg, t)) < 0 ? n : null;
      };
      for (let t = this.spent ? HIT.step : HIT.from; t < leg.time + HIT.step; t += HIT.step) {
        const now = Math.min(t, leg.time), s = near.find(o => touch(o, now));
        if (!s) continue;
        let a = Math.max(0, now - HIT.step), b = now; // o instante em que encostou, entre as duas olhadas
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if (touch(s, m)) b = m; else a = m;
        }
        return { t: b, n: touch(s, b) };
      }
      return null;
    }

    /**
     * Bateu: volta com pouca força, para longe do obstáculo, e chega ao chão já tombando.
     * @param {{t: number, n: number[]}} hit t: s do trecho em curso
     */
    bounce({ t, n }) {
      const leg = this.last, { q } = this.pose(leg, t), v = this.speed(leg, t), flat = [n[0], 0, n[2]];
      const way = V.len(flat) > 0.1 ? V.norm(flat) : Q.rotate(Q.y(this.yaw), [0, 0, 1]);
      let vel = V.mul(V.mad(v, n, -(1 + BACK.bounce) * V.dot(v, n)), BACK.keep);
      vel = V.mad(vel, way, Math.max(0, BACK.least - V.dot(vel, way)));
      leg.end = t;
      Object.assign(this, { stuck: false, way });
      this.add(this.leg(this.center(leg, t), vel, q, LUA.Flag.toppled(this.yaw, way, BACK.lean)));
    }

    /** Bateu agora em algo que se mexe, uma pessoa. @param {number[]} n para fora dela */
    bump(n) { this.bounce({ t: this.t - this.time + this.last.end, n }); }

    /** Já bateu em alguma coisa? */
    get spent() { return this.legs.length > 1; }
  }

  LUA.Toss = Toss;
})();
