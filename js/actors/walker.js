// PROTOTYPE - NOT FOR PRODUCTION
// Física de quem anda na Lua, igual para o astronauta e para o robô: só mudam os números em `spec`.
//
// Com 1,62 m/s² o corpo passa pouco tempo no chão. Andar normal só funciona até v² / (g * perna) = 0,5
// (número de Froude), perto de 0,9 m/s para um adulto; acima disso o passo vira salto. Por isso correr
// aqui é uma sequência de voos balísticos curtos: a aceleração só existe enquanto o pé toca o chão.
//
// E o pé só empurra de lado o que o corpo empurra para baixo. Numa passada o chão devolve a queda e dá o
// próximo impulso, então a velocidade muda no máximo atrito × (queda + impulso) por toque. Somado no tempo dá
// atrito × g, qualquer que seja a altura do salto: é por isso que ninguém arranca nem para de repente aqui.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, { clamp, sat, lerp, smooth, damp, TAU } = M;
  const SKIN = 0.02, STEEP = Math.cos(44 * M.DEG), SNAP = 0.22;
  const RUSH = 1.35; // vezes a velocidade de andar: acima disso só se muda de velocidade aos saltos
  const AHEAD = 0.9; // s: a inclinação do corpo é a que daria a velocidade pedida nesse tempo
  const RUN_UP = 0.35; // fração mínima da força de um pulo que sai correndo

  class Walker {
    /**
     * @param {{terrain: LUA.Terrain, spec: object, solids?: (x: number, z: number, r: number) => Array<{x: number,
     * y: number, z: number, r: number, soft?: boolean}>}} o
     * spec: walk, run (m/s), hop (m/s para cima em cada passada correndo; 0 = corre sem saltar), stance (s no chão
     * entre saltos), traction (atrito da sola; sem ele o corpo agarra o chão com `grip` e pronto), brake (m/s para
     * cima nas passadas de quem freia ou vira), grip, airGrip (m/s²), jumpMin, jumpMax (m/s), charge (s), turn (1/s),
     * spin e twist (rad/s e rad/s² com que o corpo se vira), radius, height, stride (m por ciclo andando), firstStep
     * (ponto do ciclo em que se sai andando)
     * solids: soft marca gente, que esbarra mas não derruba
     */
    constructor({ terrain, spec, solids = () => [] }) {
      Object.assign(this, {
        terrain,
        spec,
        solids,
        pos: [0, 0, 0],
        vel: [0, 0, 0],
        yaw: 0,
        yawRate: 0,
        grounded: true,
        normal: [0, 1, 0],
        crouch: 0,
        impact: 0,
        down: 0,
        distance: 0,
        /** Aceleração que o corpo pede agora (m/s², [x, z]): é para onde ele se inclina. */
        tilt: [0, 0],
        /** Batida deste quadro: { speed, away, high }; high: pegou o tronco, não só as pernas. */
        bump: null,
      });
      /**
       * Para a animação. mode: idle, walk, lope, air · phase: 0 a 1 no ciclo · lead: pé da frente (0 esquerdo, 1
       * direito)
       */
      this.gait = { mode: 'idle', phase: 0, lead: 0 };
      this.stanceTime = 0;
      this.airTime = 0;
      this.flight = 1;
      this.charging = false;
      this.leapt = false;
    }

    place(x, z, yaw = this.yaw) {
      this.pos = [x, this.terrain.height(x, z), z];
      this.yaw = yaw;
      return this.stand();
    }

    /** De pé e parado onde está. @param {number} crouch o quanto os joelhos começam dobrados */
    stand(crouch = 0) {
      this.vel = [0, 0, 0];
      this.grounded = true;
      this.gait = { mode: 'idle', phase: 0, lead: 0 };
      this.crouch = crouch;
      this.charging = false;
      this.leapt = false;
      this.down = 0;
      this.tilt = [0, 0];
      this.bump = null;
      return this;
    }

    get speed() { return Math.hypot(this.vel[0], this.vel[2]); }

    /**
     * Avança dt segundos (passos curtos por dentro).
     * @param {{move: number[], run: boolean, jump: boolean, face?: number}} input move = [x, z] no mundo,
     * comprimento até 1; face força a direção do corpo
     */
    update(dt, input, gravity) {
      this.impact = 0;
      this.bump = null;
      for (let left = Math.min(dt, 0.1); left > 1e-9; left -= 1 / 120) {
        this.step(Math.min(left, 1 / 120), input, gravity);
      }
    }

    step(dt, { move, run, jump, face }, gravity) {
      const s = this.spec;
      const want = Math.hypot(move[0], move[1]);
      const push = Math.min(want, 1);
      const dir = want > 1e-3 ? [move[0] / want, move[1] / want] : [0, 0];
      const top = run ? s.run : s.walk;
      // quanto falta para a velocidade pedida
      const dx = dir[0] * top * push - this.vel[0];
      const dz = dir[1] * top * push - this.vel[2];
      const need = Math.hypot(dx, dz);
      const rushing = s.traction > 0 && this.speed > s.walk * RUSH;
      const bounding = s.hop > 0 && (run && want > 0.2 || rushing);
      // falta muito: passadas curtas, que tocam mais o chão
      const hop = s.traction
        ? lerp(s.hop, s.brake, smooth(0.8, 3.2, need))
        : s.hop * lerp(0.7, 1, sat(this.speed / s.run));

      this.arm(dt, jump, bounding, rushing);

      // ---- velocidade horizontal: impulso da passada ou sola no chão; no ar, quase nada
      let change = s.airGrip * (want > 0 ? 1 : 0);
      if (this.grounded) {
        change = bounding && s.traction ? Math.max(s.grip, s.traction * (this.down + hop) / s.stance) : s.grip;
      }
      if (need > 1e-6 && !(this.grounded && this.charging && want < 1e-3 && need < 0.01)) {
        const k = Math.min(1, change * dt / need);
        this.vel[0] += dx * k;
        this.vel[2] += dz * k;
      }
      this.balance(dt, dx, dz, need, gravity);

      // ---- chão, passada e voo
      if (this.grounded) {
        this.stanceTime += dt;
        if (bounding && !this.charging && this.stanceTime > s.stance && this.speed > s.walk * 0.7) this.leave(hop);
      }
      if (!this.grounded) {
        this.vel[1] -= gravity * dt;
        this.airTime += dt;
      }
      for (let i = 0; i < 3; i++) this.pos[i] += this.vel[i] * dt;
      this.collide();
      this.distance += this.speed * dt;

      // ---- direção do corpo e ciclo da passada
      const aim = face !== undefined ? face : want > 0.05 ? Math.atan2(-dir[0], -dir[1]) : this.yaw;
      this.pivot(dt, aim, this.steering(face));
      const g = this.gait;
      if (!this.grounded) {
        g.mode = this.leapt ? 'air' : 'lope';
        g.phase = sat(this.airTime / this.flight);
      } else if (bounding && this.speed > s.walk * 0.7) {
        g.mode = 'lope';
      } else if (this.speed > 0.08 || Math.abs(this.yawRate) > 0.4) {
        if (g.mode === 'idle') g.phase = s.firstStep || 0;
        g.mode = 'walk';
        g.phase = (g.phase + (this.speed + Math.abs(this.yawRate) * 0.25) * dt / s.stride) % 1;
      } else { g.mode = 'idle'; }
    }

    /**
     * O pulo. Parado ou andando, agacha enquanto a tecla está apertada e sobe ao soltar. Correndo, arma no ar, entre
     * duas passadas, e sai no fim do próximo toque.
     */
    arm(dt, jump, bounding, rushing) {
      const s = this.spec;
      if (jump && (this.grounded || bounding && !this.leapt)) {
        this.charging = true;
        this.crouch = Math.min(1, this.crouch + dt / s.charge);
      } else if (!this.charging) {
        this.crouch = Math.max(0, this.crouch - dt * 4);
      }
      if (!this.grounded || !this.charging || (rushing ? this.stanceTime <= s.stance : jump)) return;
      this.leave(lerp(s.jumpMin, s.jumpMax, rushing ? Math.max(this.crouch, RUN_UP) : this.crouch));
      this.leapt = true;
    }

    /** Quem quer acelerar cai para a frente, quem quer parar senta para trás: a inclinação vem antes do impulso. */
    balance(dt, dx, dz, need, gravity) {
      if (!this.spec.traction) return;
      const pull = this.leapt && !this.grounded ? 0 : Math.min(need / AHEAD, this.spec.traction * gravity);
      const k = need > 1e-6 ? pull / need : 0;
      this.tilt = [damp(this.tilt[0], dx * k, 7, dt), damp(this.tilt[1], dz * k, 7, dt)];
    }

    /** Vira para `aim`. O corpo tem inércia: o giro ganha velocidade e freia a tempo de não passar do ponto. */
    pivot(dt, aim, hold) {
      const { turn, spin, twist } = this.spec, off = M.angle(this.yaw, aim), far = Math.abs(off);
      const rate = Math.sign(off) * Math.min(turn * far, spin, Math.sqrt(2 * twist * far)) * hold;
      this.yawRate = M.toward(this.yawRate, rate, twist * dt);
      this.yaw = M.mod(this.yaw + this.yawRate * dt + Math.PI, TAU) - Math.PI;
    }

    /** Fração do giro que o corpo consegue: no ar não há em que se apoiar para virar. */
    steering(face) {
      if (this.grounded) return 1;
      if (!this.spec.traction) return 0.45;
      return this.leapt && face === undefined ? 0 : 0.35;
    }

    /** Sai do chão com `up` m/s para cima em relação à encosta: subindo ladeira, o chão também sobe. */
    leave(up) {
      const n = this.normal, climb = -(n[0] * this.vel[0] + n[2] * this.vel[2]) / Math.max(n[1], 0.3);
      this.vel[1] = Math.max(climb, 0) + up;
      this.grounded = false;
      this.charging = false;
      this.airTime = 0;
      this.leapt = false;
      this.stanceTime = 0;
      this.flight = 2 * this.vel[1] / LUA.tune.gravity;
      this.gait.lead ^= 1;
      this.gait.phase = 0;
    }

    collide() {
      const s = this.spec, p = this.pos;
      // pedras e nave: esfera do pé e do tronco contra esferas
      for (const o of this.solids(p[0], p[2], s.radius + 0.1)) for (const h of [s.radius, s.height - s.radius]) {
        const d = [p[0] - o.x, p[1] + h - o.y, p[2] - o.z], l = V.len(d), gap = s.radius + o.r - l;
        if (gap <= 0 || l < 1e-6) continue;
        const n = V.mul(d, 1 / l);
        // de pé em cima da pedra
        if (n[1] > 0.75 && h === s.radius) {
          p[1] += gap / n[1];
          this.touch(n);
        } else {
          const f = Math.hypot(n[0], n[2]);
          if (f < 1e-6) continue;
          const nx = n[0] / f, nz = n[2] / f;
          p[0] += nx * gap;
          p[2] += nz * gap;
          const into = this.vel[0] * nx + this.vel[2] * nz;
          if (into < 0) {
            if (!o.soft && (!this.bump || -into > this.bump.speed)) {
              this.bump = { speed: -into, away: [nx, 0, nz], high: o.y + o.r - p[1] > s.height * 0.55 };
            }
            this.vel[0] -= nx * into;
            this.vel[2] -= nz * into;
          }
        }
      }
      const y = this.terrain.height(p[0], p[2]), above = p[1] - y;
      if (above <= 0 || (this.vel[1] <= 0.01 && above < (this.grounded ? SNAP : SKIN))) {
        const n = this.terrain.normal(p[0], p[2], 0.35);
        p[1] = y;
        this.touch(n);
        if (n[1] < STEEP) {
          const f = Math.hypot(n[0], n[2]) || 1, slide = (STEEP - n[1]) * 9;
          this.vel[0] += n[0] / f * slide * 0.25;
          this.vel[2] += n[2] / f * slide * 0.25;
        }
      } else if (this.grounded) {
        this.grounded = false;
        this.airTime = 0;
        this.leapt = false;
        this.flight = 1;
      }
    }

    /** Segundos até tocar o chão, se nada mudar. */
    airLeft(gravity) {
      if (this.grounded) return 0;
      const { pos, vel } = this;
      let t = 0;
      for (let i = 0; i < 4; i++) { // o chão onde vai cair depende do tempo, e o tempo do chão
        const drop = pos[1] - this.terrain.height(pos[0] + vel[0] * t, pos[2] + vel[2] * t);
        t = (vel[1] + Math.sqrt(Math.max(0, vel[1] * vel[1] + 2 * gravity * drop))) / gravity;
      }
      return Math.max(0, t);
    }

    touch(n) {
      if (!this.grounded) {
        this.down = Math.max(0, -this.vel[1]);
        this.impact = Math.max(this.impact, -this.vel[1]);
        this.stanceTime = 0;
        this.crouch = Math.max(this.charging ? this.crouch : 0, clamp(-this.vel[1] / 4, 0, 0.8));
      }
      this.grounded = true;
      this.leapt = false;
      this.vel[1] = 0;
      this.normal = n;
    }
  }

  LUA.Walker = Walker;
})();
