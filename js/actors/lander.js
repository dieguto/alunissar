// PROTOTYPE - NOT FOR PRODUCTION
// Física da nave: corpo rígido com massa que cai conforme o combustível queima, um motor que só
// empurra para cima da própria nave e jatos que só giram. Para andar de lado é preciso inclinar, e para
// parar, inclinar para o outro lado: não há ar que freie.
//
// Assistido, a nave é um helicóptero teimoso: soltar tudo segura a velocidade vertical e freia de lado,
// como o modo P66 da Apollo. Manual, o motor obedece ao dedo e a rotação também.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { clamp, sat, lerp, damp, DEG } = M;

  const STEP = 1 / 240, GYRATION = 1.62; // raio de giração (m): inércia = massa * raio²
  // mola, amortecedor, curso (m), atrito do pó, mola lateral
  const LEG = { stiff: 38000, damp: 13500, stroke: 0.55, friction: 0.75, grip: 60000 };
  const SOLE = 3.25; // m do centro da nave até a sola das pernas esticadas
  const SOFT = 0.9; // m/s do último metro, com a assistência
  // controle de atitude: rad/s² por rad, por rad/s, e giro máximo no manual (rad/s)
  const SPIN = { gain: 2.4, damp: 2.9, rate: 0.6 };

  class Lander {
    /**
     * @param {{terrain: LUA.Terrain, solids?: (x: number, z: number, r: number) => Array<{x: number, y: number, z:
     * number, r: number}>}} o
     */
    constructor({ terrain, solids = () => [] }) {
      const A = LUA.landerModel.ANCHORS;
      Object.assign(this, { terrain, solids, anchors: A, jets: new Array(A.rcs.length).fill(0) });
      // quanto cada jato gira a nave: o gás sai para um lado e o empurrão vai para o outro
      this.levers = A.rcs.map(n => V.cross(n.at, V.mul(n.dir, -1)));
      this.place({ pos: [0, 100, 0] });
    }

    /** Põe a nave em voo. */
    place({ pos, vel = [0, 0, 0], yaw = 0, fuel = LUA.tune.lander_fuel }) {
      Object.assign(this, {
        pos: pos.slice(),
        vel: vel.slice(),
        q: Q.y(yaw),
        w: [0, 0, 0],
        fuel,
        throttle: 0,
        legs: [0, 0, 0, 0],
        feet: [null, null, null, null],
        landed: false,
        crashed: null,
        still: 0,
        hold: vel[1],
        heading: yaw,
        touch: null,
        contact: false,
        events: [],
        left: 0,
      });
      return this;
    }

    /** Põe a nave já pousada em (x, z), com as pernas no nível do terreno. */
    settle(x, z, yaw = 0) {
      this.place({ pos: [x, this.terrain.height(x, z) + 3.6, z], yaw });
      for (let i = 0; i < 1500 && !this.landed; i++) this.step(STEP * 2, { assist: false }, LUA.tune.gravity);
      this.landed = true;
      this.vel = [0, 0, 0];
      this.w = [0, 0, 0];
      this.events = [];
      this.touch = null;
      return this;
    }

    get mass() { return LUA.tune.lander_mass + this.fuel; }
    get up() { return Q.rotate(this.q, [0, 1, 0]); }

    get yaw() {
      const f = Q.rotate(this.q, [0, 0, -1]);
      return Math.atan2(-f[0], -f[2]);
    }

    get tilt() { return Math.acos(clamp(this.up[1], -1, 1)); }
    /** Altura da sola das pernas acima do chão. */
    get altitude() { return this.pos[1] - SOLE - this.terrain.height(this.pos[0], this.pos[2]); }
    /** Ponto do modelo no mundo. */
    point(p) { return V.add(this.pos, Q.rotate(this.q, p)); }
    dir(d) { return Q.rotate(this.q, d); }
    matrix() { return LUA.mat4.trs(this.pos, this.q); }

    /**
     * Avança a física em passos fixos de 1/240 s.
     * @param {number} dt
     * @param {{assist: boolean, up?: boolean, down?: boolean, move?: number[], turn?: number, pitch?: number,
     * roll?: number, climb?: number, drift?: number[]}} input
     * move: direção pedida no mundo, [x, z] até 1 (assistido) · turn, pitch, roll: -1 a 1 · climb e drift:
     * velocidades exatas pedidas pelo piloto automático (m/s)
     * @param {number} gravity
     */
    update(dt, input, gravity) {
      this.left = Math.min(this.left + dt, 0.1);
      for (; this.left >= STEP; this.left -= STEP) this.step(STEP, input, gravity);
    }

    /** Acorda a nave pousada para decolar. */
    launch() {
      if (this.landed) {
        this.landed = false;
        this.still = 0;
        this.hold = 0.8;
        this.touch = null;
        this.heading = this.yaw;
      }
    }

    step(dt, input, gravity) {
      if (this.crashed) return;
      if (this.landed) {
        this.throttle = 0;
        this.jets.fill(0);
        return;
      }
      const T = LUA.tune;
      const wantSpin = input.assist ? this.assist(dt, input, gravity) : this.manual(dt, input);
      let thrust = 0;
      if (this.fuel > 0) {
        thrust = this.throttle * T.lander_thrust;
        this.fuel = Math.max(0, this.fuel - thrust / T.exhaust_speed * dt);
        if (!this.fuel) this.events.push({ type: 'dry' });
      } else {
        this.throttle = 0;
      }
      const spin = V.limit(wantSpin, T.rcs_accel), body = Q.rotate(Q.conj(this.q), spin);
      this.levers.forEach((l, i) => {
        this.jets[i] = damp(this.jets[i], sat(V.dot(l, body) / (V.len(l) * T.rcs_accel) * 1.6 - 0.12), 30, dt);
      });

      const m = this.mass, inertia = m * GYRATION * GYRATION;
      let force = V.add(V.mul(this.up, thrust), [0, -m * gravity, 0]), torque = V.mul(spin, inertia);
      const ground = this.legsPush(dt, force, torque);
      if (this.crashed) return;
      this.vel = V.mad(this.vel, ground.force, dt / m);
      this.w = V.mad(this.w, ground.torque, dt / inertia);
      this.pos = V.mad(this.pos, this.vel, dt);
      this.q = Q.spin(this.q, this.w, dt);
      const belly = this.hullHits(dt, gravity);
      if (this.crashed) return;
      if ((ground.feet >= 3 || belly) && thrust === 0 && V.len(this.vel) < 0.045 && V.len(this.w) < 0.03) {
        this.still += dt;
        if (this.still > 0.7) {
          this.landed = true;
          this.vel = [0, 0, 0];
          this.w = [0, 0, 0];
          this.events.push({ type: 'landed', ...this.touch });
        }
      } else {
        this.still = 0;
      }
    }

    /** Assistido: escolhe para onde a nave deve apontar e quanto empurrar para obter a velocidade pedida. */
    assist(dt, { up, down, move = [0, 0], turn = 0, climb, drift }, gravity) {
      const T = LUA.tune, v = this.vel, m = this.mass;
      let rise;
      if (climb !== undefined) {
        rise = clamp((climb - v[1]) * 1.4, -T.sink_accel, T.climb_accel);
        this.hold = climb;
      } else if (up || down) {
        rise = up ? T.climb_accel * sat((9 - v[1]) / 2) : -T.sink_accel * sat((v[1] + 15) / 3);
        this.hold = v[1];
      } else {
        if (Math.abs(this.hold) < 0.2) this.hold = 0;
        rise = clamp((this.hold - v[1]) * 1.6, -T.sink_accel, T.climb_accel);
      }
      // encostou uma perna: motor desligado
      const rising = up || climb > 0;
      if (this.touch && !rising) {
        this.throttle = M.toward(this.throttle, 0, 4 * dt);
        return V.mul(this.w, -SPIN.damp);
      }
      // perto do chão a assistência não deixa cair depressa, nem com a tecla apertada
      if (climb === undefined && !up) {
        const safest = -((down ? 2 : 1.1) + Math.max(this.altitude, 0) * (down ? 0.2 : 0.1));
        this.hold = Math.max(this.hold, safest);
        if (v[1] < safest) rise = clamp((safest - v[1]) * 2, rise, T.climb_accel);
      }
      // a sonda tocou: desce o último metro devagar
      if (this.contact && !rising) {
        rise = clamp((Math.max(this.hold, -SOFT) - v[1]) * 2.2, -T.sink_accel, T.climb_accel);
      }
      const goal = drift || [move[0] * T.drift_speed, move[1] * T.drift_speed];
      const lift = Math.max(gravity + rise, 0.35);
      const most = Math.tan(T.max_tilt * DEG) * lift;
      let ax = (goal[0] - v[0]) * 0.5, az = (goal[1] - v[2]) * 0.5;
      const a = Math.hypot(ax, az);
      if (a > most) {
        ax *= most / a;
        az *= most / a;
      }
      const want = V.norm([ax, lift, az]);
      const now = this.up;
      const need = m * Math.hypot(ax, lift, az) * Math.max(0, V.dot(now, want));
      this.throttle = M.toward(this.throttle, sat(need / T.lander_thrust), T.throttle_rate * dt);
      this.heading += turn * 0.7 * dt;
      const e = Q.between(now, want);
      const s = e[3] < 0 ? -2 : 2;
      const yaw = M.angle(this.yaw, this.heading);
      const err = V.add([e[0] * s, e[1] * s, e[2] * s], V.mul(now, clamp(yaw, -0.6, 0.6)));
      return V.sub(V.mul(err, SPIN.gain), V.mul(this.w, SPIN.damp));
    }

    /** Manual: os jatos seguem o giro pedido e param quando se solta; o motor abre enquanto a tecla está apertada. */
    manual(dt, { up, pitch = 0, roll = 0, turn = 0 }) {
      const T = LUA.tune;
      this.throttle = M.toward(this.throttle, up && this.fuel > 0 ? 1 : 0, T.throttle_rate * dt * (up ? 0.7 : 1.4));
      this.hold = this.vel[1];
      this.heading = this.yaw;
      const want = Q.rotate(this.q, [pitch * SPIN.rate, turn * SPIN.rate, roll * SPIN.rate]);
      return V.mul(V.sub(want, this.w), 3.2);
    }

    /** Altura do que há embaixo de uma perna: o chão ou o topo de uma pedra. */
    support(x, z) {
      let y = this.terrain.height(x, z);
      for (const s of this.solids(x, z, 0.4)) {
        const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (d2 < s.r * s.r) y = Math.max(y, s.y + Math.sqrt(s.r * s.r - d2));
      }
      return y;
    }

    /** Quatro pernas com mola, amortecedor e atrito. Soma as forças do chão às que já existem. */
    legsPush(dt, force, torque) {
      const T = LUA.tune, up = this.up;
      let feet = 0, probes = false;
      this.anchors.pads.forEach((pad, k) => {
        const arm = Q.rotate(this.q, pad);
        const at = V.add(this.pos, arm);
        const floor = this.support(at[0], at[2]);
        const gap = floor - at[1];
        if (k && gap > -this.anchors.probe) probes = true;
        if (gap <= 0) {
          this.legs[k] = damp(this.legs[k], 0, 1.2, dt);
          this.feet[k] = null;
          return;
        }
        const v = V.add(this.vel, V.cross(this.w, arm)), squeeze = gap / Math.max(up[1], 0.4), rate = -v[1];
        feet++;
        if (!this.feet[k]) {
          this.feet[k] = [at[0], at[2]];
          this.meet(rate, Math.hypot(v[0], v[2]));
          if (this.crashed) return;
        }
        if (squeeze > LEG.stroke + 0.35) {
          this.crash('perna');
          return;
        }
        const over = Math.max(0, squeeze - LEG.stroke);
        const brake = (rate > 0 ? LEG.damp : LEG.damp * 0.8) * rate;
        const push = Math.max(0, LEG.stiff * (squeeze + 9 * over) + brake);
        const n = this.terrain.normal(at[0], at[2], 0.6);
        const foot = this.feet[k];
        // passou do atrito: escorrega
        let fx = (foot[0] - at[0]) * LEG.grip - v[0] * 9000;
        let fz = (foot[1] - at[2]) * LEG.grip - v[2] * 9000;
        const pull = Math.hypot(fx, fz), most = push * LEG.friction;
        if (pull > most && pull > 0) {
          fx *= most / pull;
          fz *= most / pull;
          foot[0] = lerp(foot[0], at[0], 0.06);
          foot[1] = lerp(foot[1], at[2], 0.06);
        }
        const f = [fx + n[0] * push * 0.25, push, fz + n[2] * push * 0.25];
        force = V.add(force, f);
        torque = V.add(torque, V.cross(arm, f));
        this.legs[k] = clamp(squeeze, 0, LEG.stroke);
      });
      if (probes && !this.contact) {
        this.contact = true;
        this.events.push({ type: 'contact' });
      }
      if (!probes && !feet && this.contact && this.altitude > 3) this.contact = false;
      if (feet && this.tilt > 48 * DEG) this.crash('tombo');
      return { force, torque, feet };
    }

    /** Primeiro toque de uma perna: decide entre pouso e queda. */
    meet(down, slide) {
      const T = LUA.tune;
      if (down > T.crash_speed) return this.crash('forte');
      if (slide > T.crash_slide) return this.crash('lado');
      if (!this.touch) {
        this.touch = { down, slide, tilt: this.tilt, fuel: this.fuel };
        this.events.push({ type: 'touch', down, slide });
      } else {
        this.touch.down = Math.max(this.touch.down, down);
      }
    }

    /**
     * O corpo da nave encostando no chão ou em pedra.
     * @returns {boolean} está apoiada de barriga num calombo, com as pernas no ar: ali também se para
     */
    hullHits(dt, gravity) {
      let belly = false;
      for (const s of this.anchors.hull.slice(0, 3)) {
        const at = this.point(s.at), deep = this.terrain.height(at[0], at[2]) + s.r - at[1];
        if (deep <= 0) continue;
        if (-this.vel[1] > 2 || Math.hypot(this.vel[0], this.vel[2]) > 2.5 || deep > 0.8) return this.crash('casco');
        this.pos[1] += deep;
        this.vel[1] = Math.max(this.vel[1], 0);
        belly = true;
      }
      if (belly) { // o casco também raspa: atrito vezes peso, enquanto houver velocidade
        const v = Math.hypot(this.vel[0], this.vel[2]), k = v > 0 ? Math.max(0, 1 - LEG.friction * gravity * dt / v) : 0;
        this.vel[0] *= k;
        this.vel[2] *= k;
        this.w = V.mul(this.w, Math.exp(-3 * dt));
      }
      for (const s of this.solids(this.pos[0], this.pos[2], 3)) {
        if (V.dist([s.x, s.y, s.z], this.point([0, -0.9, 0])) < s.r + 1.9) this.crash('pedra');
      }
      return belly;
    }

    crash(why) {
      if (this.crashed) return;
      this.crashed = why;
      this.throttle = 0;
      this.jets.fill(0);
      this.events.push({ type: 'crash', why, speed: V.len(this.vel) });
    }

    /** Pontos onde a nave barra quem anda, no mundo. */
    spheres() {
      return this.anchors.hull.map(s => {
        const p = this.point(s.at);
        return { x: p[0], y: p[1], z: p[2], r: s.r };
      });
    }
  }

  LUA.Lander = Lander;

  /**
   * Piloto automático: devolve os comandos assistidos que levam a nave até um ponto e a pousam.
   * @param {LUA.Lander} ship @param {number[]} target [x, z] @param {number} size volta do mundo (m)
   * @param {number} [pace] fração da velocidade de sempre: 1 desce sem perder tempo
   */
  LUA.autopilot = function (ship, target, size, pace = 1) {
    const dx = M.wrapDelta(ship.pos[0], target[0], size);
    const dz = M.wrapDelta(ship.pos[2], target[1], size);
    const far = Math.hypot(dx, dz);
    const h = ship.altitude;
    const fast = Math.min(14, Math.sqrt(2 * 0.42 * far), far * 0.22) * pace;
    const k = far > 0.05 ? fast / far : 0;
    const ready = far < 2.5 && Math.hypot(ship.vel[0], ship.vel[2]) < 0.8;
    const floor = far > 6 ? Math.min(60, 8 + far * 0.35) : ready ? -4 : 7;
    const climb = h < floor ? clamp((floor - h) * 0.25, 0, 3) : -clamp((h - floor) * 0.16, 0.85, 9) * pace;
    return { assist: true, climb, drift: [dx * k, dz * k] };
  };
})();
