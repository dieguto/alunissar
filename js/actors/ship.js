// PROTOTYPE - NOT FOR PRODUCTION
// Uma nave inteira: a física do pouso mais o que se mexe nela (escotilha, porão e rampa, antena, pernas), a
// chama do motor e, se der errado, os pedaços voando.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { sat, damp, clamp, lerp, smooth } = M;
  const LOOSE = ['hatch', 'bay', 'dish']; // o que se solta numa queda
  const STEP = 0.31, RAIL = 0.23; // degrau da escada e meia largura dos corrimãos (m)
  const SIZE = { whole: 6.9, wreck: 60 }; // m: raio que contém a nave inteira e os pedaços dela
  const NEAR = 14; // m: quem está mais perto que isto está ao pé da nave

  class Ship {
    /**
     * @param {{mesh: object, cockpit: object, surface: LUA.Surface, rocks: LUA.Rocks, fx: LUA.Effects,
     * earth: number[], team?: object}} o cockpit: o que se vê de dentro · earth: direção da Terra, para onde a antena
     * aponta · team: pintura da nação (LUA.nationLook)
     */
    constructor({ mesh, cockpit, surface, rocks, fx, earth, team = null }) {
      Object.assign(this, { surface, fx, earth });
      this.lander = new LUA.Lander({ terrain: surface.terrain, solids: (x, z, r) => rocks.solids(x, z, r) });
      this.anchors = this.lander.anchors;
      this.rig = new LUA.Rig(LUA.landerModel.BONES);
      this.object = { mesh, rig: this.rig, dust: 0.35, dustTop: 2.4, team, size: SIZE.whole };
      this.cabin = { mesh: cockpit, rig: new LUA.Rig([{ name: 'body', at: [0, 0, 0] }]), noShadow: true };
      this.rests = Object.fromEntries(LUA.landerModel.BONES.map(b => [b.name, b.at]));
      this.ramped = false;
      this.reset();
    }

    reset() {
      this.hatch = 0;
      this.bay = 0;
      this.want = { hatch: 0, bay: 0 };
      this.slope = 0.55;
      this.wreck = null;
      this.object.size = SIZE.whole;
      this.foldRamp();
      this.rig.reset();
      this.pose();
    }

    get yaw() { return this.lander.yaw; }

    /** O ponto está ao pé da nave? @param {number[]} p */
    near(p) { return Math.hypot(p[0] - this.lander.pos[0], p[2] - this.lander.pos[2]) < NEAR; }

    // ---- porão ------------------------------------------------------------------------------------------
    /** Manda abrir o porão. A inclinação da rampa é a que faz a ponta encostar no chão daquele lugar. */
    openBay() {
      if (this.want.bay) return;
      const { hinge, out, length } = this.anchors.bay;
      const tip = s => this.lander.point(
        V.add(hinge, V.add(V.mul(out, Math.cos(s) * length), [0, -Math.sin(s) * length, 0]))
      );
      let low = 0.05, high = 1.15;
      for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2, p = tip(mid);
        if (p[1] > this.surface.terrain.height(p[0], p[2]) + 0.03) low = mid; else high = mid;
      }
      this.slope = low;
      this.tip = tip(low);
      this.want.bay = 1;
      this.fx.audio.play('ramp');
    }

    closeBay() {
      this.want.bay = 0;
      this.foldRamp();
    }

    /** O chão tem uma rampa só: quem a abriu é quem a recolhe. */
    foldRamp() {
      if (this.ramped) this.surface.closeRamp();
      this.ramped = false;
    }

    /** Piso do porão e direção da saída, no mundo. */
    kennel() { return { at: this.lander.point(this.anchors.bay.floor), yaw: this.yaw + this.anchors.bay.yaw }; }

    // ---- escada -----------------------------------------------------------------------------------------
    /** Caminho dos pés, da varanda ao chão, no mundo. */
    ladder() {
      const path = this.anchors.climb.map(p => this.lander.point(p)), last = path[path.length - 1];
      last[1] = this.surface.terrain.height(last[0], last[2]);
      const lengths = path.slice(1).map((p, i) => V.dist(p, path[i]));
      const total = lengths.reduce((a, b) => a + b, 0);
      const at = s => {
        let left = clamp(s, 0, total);
        for (let i = 0; i < lengths.length; i++) {
          if (left <= lengths[i] || i === lengths.length - 1) {
            return V.lerp(path[i], path[i + 1], sat(left / lengths[i]));
          }
          left -= lengths[i];
        }
        return last;
      };
      return { at, total, foot: last, yaw: this.yaw + Math.PI };
    }

    /** Pés e mãos de quem está a `s` metros do topo da escada: um pé por degrau, mãos nos corrimãos. */
    hold(ladder, s) {
      const right = Q.rotate(Q.y(ladder.yaw), [1, 0, 0]);
      const c = s / (2 * STEP);
      const rung = i => {
        const q = c - i * 0.5, n = Math.floor(q);
        return (n + smooth(0.45, 1, q - n) + i * 0.5) * 2 * STEP;
      };
      const foot = [0, 1].map(i => V.mad(ladder.at(rung(i)), right, i ? 0.13 : -0.13));
      const rail = Q.rotate(Q.y(ladder.yaw), [0, 0, -1]);
      const hand = [0, 1].map(i => {
        const p = ladder.at(rung(1 - i));
        return V.add(V.mad(V.mad(p, right, i ? RAIL : -RAIL), rail, 0.26), [0, 1.28, 0]);
      });
      return { feet: foot, hands: hand };
    }

    /** Põe alguém na escada, a `s` metros do topo. @param {LUA.Astronaut} who @param {object} ladder de ladder() */
    climb(dt, who, ladder, s) {
      const w = who.walker;
      w.pos = ladder.at(s).slice();
      w.yaw = ladder.yaw;
      w.yawRate = w.impact = 0;
      w.stand();
      who.lookAhead();
      who.animate(dt, { type: 'climb', ...this.hold(ladder, s) });
    }

    // ---- queda ------------------------------------------------------------------------------------------
    /** Solta porta, porão e antena, abre as pernas e deita o corpo no chão. */
    shatter(rng) {
      const l = this.lander, away = V.limit(l.vel, 5);
      const lean = V.norm([away[0] * 0.12 + rng.range(-0.4, 0.4), 0.9, away[2] * 0.12 + rng.range(-0.4, 0.4)]);
      this.object.size = SIZE.wreck;
      this.wreck = {
        age: 0,
        from: l.q,
        to: Q.mul(Q.between([0, 1, 0], lean), l.q),
        parts: LOOSE.map(name => ({
          name,
          pos: l.point(this.rests[name]),
          vel: V.add(V.mul(away, 0.6), [rng.range(-6, 6), rng.range(3, 9), rng.range(-6, 6)]),
          axis: V.norm([rng.gauss(), rng.gauss(), rng.gauss()]),
          rate: rng.range(2, 8),
          turn: 0,
        })),
        splay: [0, 1, 2, 3].map(() => rng.range(0.35, 1.05)),
      };
    }

    scatter(dt, gravity) {
      const w = this.wreck, l = this.lander, terrain = this.surface.terrain;
      w.age += dt;
      l.q = Q.slerp(w.from, w.to, smooth(0, 1.1, w.age));
      l.pos[1] = damp(l.pos[1], terrain.height(l.pos[0], l.pos[2]) + 1.25, 6, dt);
      const back = Q.conj(l.q);
      for (const p of w.parts) {
        p.vel[1] -= gravity * dt;
        p.pos = V.mad(p.pos, p.vel, dt);
        p.turn += p.rate * dt;
        const floor = terrain.height(p.pos[0], p.pos[2]) + 0.25;
        if (p.pos[1] < floor) {
          p.pos[1] = floor;
          p.vel = [p.vel[0] * 0.55, Math.abs(p.vel[1]) * 0.3, p.vel[2] * 0.55];
          p.rate *= 0.5;
        }
        const at = Q.rotate(back, V.sub(p.pos, l.pos));
        this.rig.move(p.name, V.sub(at, this.rests[p.name])).rot(p.name, Q.axis(p.axis, p.turn));
      }
      w.splay.forEach((most, k) => { // cada perna gira em volta do quadril e leva o prato junto
        const hip = this.rests['leg' + k];
        const arm = V.sub(this.rests['foot' + k], hip);
        const turn = Q.axis(V.norm([-arm[2], 0, arm[0]]), -most * smooth(0, 0.35, w.age));
        this.rig.rot('leg' + k, turn).rot('foot' + k, turn).move('foot' + k, V.sub(Q.rotate(turn, arm), arm));
      });
      this.rig.solve(l.matrix());
    }

    // ---- quadro a quadro ----------------------------------------------------------------------------------
    pose() {
      const l = this.lander, d = Q.rotate(Q.conj(l.q), this.earth);
      LUA.landerModel.pose(this.rig, {
        legs: l.legs,
        probes: l.touch || l.landed ? 0 : 1,
        hatch: this.hatch,
        bay: this.bay,
        slope: this.slope,
        dish: [Math.atan2(-d[0], -d[2]), Math.asin(clamp(d[1], -1, 1))],
      }).solve(l.matrix());
      this.cabin.rig.solve(l.matrix());
    }

    update(dt, gravity) {
      if (this.wreck) {
        this.scatter(dt, gravity);
        return;
      }
      this.hatch = M.toward(this.hatch, this.want.hatch, dt / 0.8);
      const before = this.bay;
      this.bay = M.toward(this.bay, this.want.bay, dt / 2.3);
      if (this.bay === 1 && before < 1) {
        const b = this.anchors.bay;
        this.surface.openRamp(this.lander.point(b.hinge), this.tip, b.half, 1.7);
        this.ramped = true;
        this.fx.dust.spray(this.tip, { count: 60, up: 0.7, out: 1.4, size: 0.06, alpha: 0.5, radius: 0.5 });
      }
      this.pose();
    }

    /** Chama do motor e dos jatos, para a camada LUA.Plume. */
    flames() {
      const l = this.lander, n = this.anchors.nozzle, list = [];
      if (l.throttle > 0.02) {
        list.push({
          at: l.point(n.at),
          dir: V.mul(l.up, -1),
          power: lerp(0.45, 1, l.throttle),
          radius: n.radius * 0.86,
          spread: 1.7,
          length: 6 + 7 * l.throttle,
          kind: 0,
        });
      }
      l.jets.forEach((k, i) => {
        if (k > 0.2) {
          list.push({
            at: l.point(this.anchors.rcs[i].at),
            dir: l.dir(this.anchors.rcs[i].dir),
            power: k,
            radius: 0.03,
            spread: 0.22,
            length: 1.1,
            kind: 1,
          });
        }
      });
      return list;
    }

    /** Clarão do motor no chão, ou null com ele desligado. */
    glow() {
      const l = this.lander;
      if (l.throttle < 0.03) return null;
      return {
        pos: V.mad(l.point(this.anchors.nozzle.at), l.up, -1.4),
        reach: 40,
        soft: 3,
        color: V.mul([26, 14.5, 7.5], l.throttle),
      };
    }

    /** Luz fraca dos instrumentos, para quem está dentro. */
    cabinLight() {
      const { eye } = this.anchors.pilot;
      return { pos: this.lander.point(V.add(eye, [0.2, 0.1, 0.1])), cos: -2, reach: 2, color: [0.2, 0.18, 0.15] };
    }

    /** Faróis de pouso. */
    headlight() {
      const h = this.anchors.lamp;
      return {
        pos: this.lander.point(h.at),
        dir: this.lander.dir(h.dir),
        cos: Math.cos(0.62),
        reach: 110,
        soft: 30,
        color: [230, 216, 184],
      };
    }
  }

  LUA.Ship = Ship;
})();
