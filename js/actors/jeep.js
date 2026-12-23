// PROTOTYPE - NOT FOR PRODUCTION
// O jipe como ator: junta a física (rover.js), o modelo (rover-model.js), quem está no banco e o que as rodas deixam no
// chão. Não conhece regra nenhuma: quem decide quem sobe, quem é atropelado e quem cai é garage.js.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { DEG, clamp } = M;
  const HALF = [1.03, 1.56]; // m do meio até a beirada, de lado e de comprido
  // o que barra quem está a pé: as rodas, a frente, a traseira e os dois bancos
  const BODY = [
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ at: [x * 0.915, 0.45, z * 1.15], r: 0.45 })),
    { at: [0, 0.5, -1.2], r: 0.42 }, { at: [0, 0.5, 1.2], r: 0.42 },
    { at: [-0.46, 0.36, 0.1], r: 0.3 }, { at: [0.46, 0.36, 0.1], r: 0.3 },
  ];
  const LAMP = { at: [0, 0.62, -1.72], dir: V.norm([0, -0.075, -1]) };
  const PRINT = 0.8;                     // m entre dois carimbos da mesma roda
  const TURNING = { speed: 0.4, slip: 0.6 }; // m/s a partir dos quais a roda levanta pó

  class Jeep {
    /**
     * @param {{surface: LUA.Surface, solids: (x: number, z: number, r: number) => object[], fx: LUA.Effects, object: object,
     * earth: number[]}} o solids: o que barra o jipe · earth: direção da Terra, que a antena segue
     */
    constructor({ surface, solids, fx, object, earth }) {
      Object.assign(this, { fx, object, earth, rover: new LUA.Rover({ ground: surface, solids }), body: new LUA.RoverBody() });
      object.rig = this.body.rig;
      /** Está nesta partida? */
      this.out = false;
      /** Quem está no banco, ou pulando para ele: um LUA.Astronaut. */
      this.driver = null;
      this.order = LUA.Rover.HOLD;
      /** Velocidade antes do quadro atual: é com ela que voa quem não vinha preso no banco. */
      this.before = [0, 0, 0];
      /** Ponto do mundo que a câmera dele acompanha. */
      this.watch = null;
      /** Onde cada roda deixou o último carimbo. */
      this.prints = [null, null, null, null];
    }

    get pos() { return this.rover.p; }
    /** m/s na horizontal. */
    get speed() { return Math.hypot(this.rover.vel[0], this.rover.vel[2]); }

    /** Estacionado e vazio. */
    park(x, z, yaw) {
      this.vacate();
      this.out = true;
      this.rover.place(x, z, yaw);
      this.prints.fill(null);
      this.body.update(1 / 60, this.rover, { earth: this.earth });
      return this;
    }

    /** Fora da partida. */
    stow() {
      this.vacate();
      this.out = false;
    }

    /** O banco fica vazio, na hora. */
    vacate() {
      if (this.driver) this.driver.ride = null;
      this.driver = null;
      this.object.team = null;
      this.watch = null;
    }

    // ---- medidas para quem está em volta
    /** Onde se pisa para subir ou descer. @param {-1|1} side */
    door(side) {
      const [x, y, z] = LUA.RoverBody.DOOR, p = this.rover.point([side * x, y, z]);
      return [p[0], this.rover.ground.height(p[0], p[2]), p[2]];
    }

    /** Um ponto do mundo no espaço do jipe. */
    local(p) { return Q.rotate(Q.conj(this.rover.q), V.sub(p, this.rover.p)); }

    /**
     * Da beirada do jipe até alguém.
     * @param {number[]} p os pés de quem está perto
     * @returns {{far: number, way: number[], arm: number[]}|null} far: m · way: rumo na horizontal · arm: do centro de massa
     * até a beirada · null: passa por cima
     */
    toward(p) {
      const { rover } = this, d = this.local(p);
      if (d[1] > LUA.Rover.SHAPE.tall) return null;
      const edge = [clamp(d[0], -HALF[0], HALF[0]), 0.5, clamp(d[2], -HALF[1], HALF[1])];
      const off = rover.dir([d[0] - edge[0], 0, d[2] - edge[2]]), far = Math.hypot(off[0], off[2]);
      const way = far > 1e-3 ? [off[0] / far, 0, off[2] / far] : V.norm([rover.vel[0], 1e-6, rover.vel[2]]);
      return { far, way, arm: V.sub(rover.point(edge), rover.com) };
    }

    /** Vem embalado: nessa velocidade ele não empurra ninguém, atropela. */
    get rushing() { return this.speed >= LUA.tune.jeep_hit; }

    /**
     * Algum pedaço de alguém caído está dentro do contorno do jipe?
     * @param {{body: {root: {p: number[], q: number[]}}}} fallen
     */
    covers({ body: { root: { p, q } } }) {
      return LUA.Tumble.BALLS.some(({ at, r }) => {
        const [x, y, z] = this.local(V.add(p, Q.rotate(q, at)));
        return Math.abs(x) < HALF[0] + r && Math.abs(z) < HALF[1] + r && y - r < LUA.Rover.SHAPE.tall;
      });
    }

    /**
     * Esferas em que as pessoas esbarram, cada uma com a velocidade que tem. `soft` não derruba quem corre contra elas;
     * `jeep` diz a quem está caindo o que é.
     */
    spheres() {
      return BODY.map(({ at, r }) => {
        const p = this.rover.point(at);
        return { x: p[0], y: p[1], z: p[2], r, vel: this.rover.speedAt(at), soft: true, jeep: this };
      });
    }

    /** Os faróis, no formato da lista de lanternas da cena. */
    beam() {
      const { rover } = this;
      return {
        pos: rover.point(LAMP.at), dir: rover.dir(LAMP.dir), cos: Math.cos(34 * DEG), reach: 80, soft: 30, color: [150, 138, 116],
      };
    }

    // ---- quadro a quadro
    /** @param {object} order pedais e volante: ver Rover.update */
    step(dt, order, gravity) {
      const { rover, body, earth, watch } = this;
      this.order = order;
      this.before = rover.vel.slice();
      rover.update(dt, order, gravity);
      body.update(dt, rover, { order, earth, watch });
      this.object.glow = this.driver && this.driver.lamp ? 3 : 0.12;
      if (!rover.asleep) this.trail(dt);
    }

    /** Marca da malha, pó das rodas e baque da lataria. */
    trail(dt) {
      const { rover, fx } = this, { hits } = rover;
      rover.wheels.forEach((w, i) => {
        if (!w.push) {
          this.prints[i] = null; // no ar
          return;
        }
        const last = this.prints[i] || (this.prints[i] = w.foot), gone = Math.hypot(w.foot[0] - last[0], w.foot[2] - last[2]);
        if (gone > PRINT) {
          fx.tread(last, w.foot);
          this.prints[i] = w.foot;
        }
        if (Math.abs(w.rate) * LUA.Rover.SHAPE.wheel > TURNING.speed || w.slip > TURNING.slip) fx.rooster(dt, w, rover);
      });
      if (hits.length) fx.thud(hits);
    }
  }

  LUA.Jeep = Jeep;
})();
