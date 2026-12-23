// PROTOTYPE - NOT FOR PRODUCTION
// A câmera do jogo: gira em volta de quem se controla, não entra no chão nem na nave e passa de um plano a
// outro sem corte. Também sabe ser o olho de alguém (visor, janela) e uma câmera parada (escada, título).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { clamp, damp, lerp, smooth, DEG } = M;
  const FLOOR = 0.28, BLEND = 0.9; // m acima do chão; s para passar de um plano a outro

  class CameraRig {
    /** @param {{terrain: LUA.Terrain}} o */
    constructor({ terrain }) {
      Object.assign(this, {
        terrain,
        yaw: 0,
        pitch: -0.12,
        reach: 5,
        zoom: 1,
        shake: 0,
        lift: 0,
        clock: 0,
        idle: 0,
        shaking: true,
      });
      this.pose = { eye: [0, 10, 0], fwd: [0, 0, -1], up: [0, 1, 0], fov: 1 };
      this.from = null;
      this.mix = 1;
      this.focus = [0, 0, 0];
    }

    /** Próximo plano começa de onde a câmera está agora e desliza até ele. */
    glide(time = BLEND) {
      this.from = { ...this.pose };
      this.mix = 0;
      this.time = time;
    }

    cut() {
      this.from = null;
      this.mix = 1;
    }

    kick(amount) { this.shake = Math.max(this.shake, amount); }

    /**
     * Gira com o mouse.
     * @param {number} dt
     * @param {number[]} look [direita, cima] em radianos
     * @param {number[]} limits pitch mínimo e máximo
     */
    turn(dt, look, limits) {
      this.yaw = M.mod(this.yaw - look[0] + Math.PI, M.TAU) - Math.PI;
      this.pitch = clamp(this.pitch + look[1], limits[0], limits[1]);
      this.idle = Math.hypot(look[0], look[1]) > 1e-4 ? 0 : this.idle + dt;
    }

    /** Sem mouse há `idle` segundos, volta devagar para trás de quem anda. */
    settle(dt, yaw, strength, idle = 1.6) {
      if (this.idle > idle) this.yaw = M.dampAngle(this.yaw, yaw, 1.3 * strength, dt);
    }

    /** Sem mouse há `idle` segundos, sobe ou desce o olhar devagar até `pitch`. */
    tip(dt, pitch, strength, idle = 1.6) {
      if (this.idle > idle) this.pitch = damp(this.pitch, pitch, strength, dt);
    }

    get fwd() {
      const c = Math.cos(this.pitch);
      return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
    }

    /** Vetor [direita, frente] do teclado -> direção [x, z] no mundo. */
    toWorld([right, ahead]) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      return [c * right - s * ahead, -s * right - c * ahead];
    }

    // ---- planos ------------------------------------------------------------------------------------------
    /**
     * Em volta de um ponto, a `dist` metros, encurtando se o relevo ou a nave ficam no meio.
     * @param {number} dt
     * @param {number[]} at
     * @param {number} dist
     * @param {number} fov graus
     * @param {Array<{x: number, y: number, z: number, r: number}>} [walls]
     */
    orbit(dt, at, dist, fov, walls = []) {
      const back = V.mul(this.fwd, -1);
      let free = dist;
      for (const s of walls) { // raio contra esfera, só se o alvo está fora dela
        const c = V.sub([s.x, s.y, s.z], at);
        const r = s.r + 0.3;
        const along = V.dot(c, back);
        const d2 = V.dot(c, c) - along * along;
        if (V.len(c) > r && along > 0 && d2 < r * r) {
          free = Math.min(free, Math.max(0.8, along - Math.sqrt(r * r - d2)));
        }
      }
      this.reach = damp(this.reach, free, free < this.reach ? 14 : 3, dt);
      const eye = V.mad(at, back, this.reach);
      let lift = 0; // sobe o bastante para nenhum morro entre a câmera e o alvo tapar a vista
      for (let i = 2; i <= 8; i++) {
        const k = i / 8, p = V.lerp(at, eye, k);
        lift = Math.max(lift, (this.terrain.height(p[0], p[2]) + FLOOR - p[1]) / k);
      }
      this.lift = damp(this.lift, lift, lift > this.lift ? 18 : 4, dt);
      eye[1] += Math.max(this.lift, 0);
      eye[1] = Math.max(eye[1], this.terrain.height(eye[0], eye[2]) + FLOOR);
      this.set(
        dt, eye, this.lift > 0.01 ? V.norm(V.sub(V.mad(at, this.fwd, 0.01), eye)) : this.fwd, [0, 1, 0], fov, at
      );
    }

    /** O olho de alguém. */
    eye(dt, eye, fwd, up, fov, focus = eye) { this.set(dt, eye, fwd, up, fov, focus); }

    /** Parada num ponto, olhando para outro. */
    still(dt, eye, at, fov, focus = at) {
      this.set(
        dt,
        [eye[0], Math.max(eye[1], this.terrain.height(eye[0], eye[2]) + FLOOR), eye[2]],
        V.norm(V.sub(at, eye)),
        [0, 1, 0],
        fov,
        focus
      );
    }

    set(dt, eye, fwd, up, fov, focus) {
      this.clock += dt;
      let pose = { eye, fwd, up, fov: fov * DEG * this.zoom };
      if (this.mix < 1 && this.from) {
        this.mix = Math.min(1, this.mix + dt / this.time);
        const k = smooth(0, 1, this.mix), a = this.from;
        pose = {
          eye: V.lerp(a.eye, eye, k),
          fwd: V.norm(V.lerp(a.fwd, fwd, k)),
          up: V.norm(V.lerp(a.up, up, k)),
          fov: lerp(a.fov, pose.fov, k),
        };
        pose.eye[1] = Math.max(pose.eye[1], this.terrain.height(pose.eye[0], pose.eye[2]) + FLOOR);
      }
      this.pose = pose;
      this.focus = focus;
      this.shake = damp(this.shake, 0, 3.2, dt);
    }

    /** Câmera no formato que o renderizador lê. */
    view(near) {
      const { eye, fov } = this.pose;
      let { fwd, up } = this.pose;
      if (this.shaking && this.shake > 0.0005) {
        const t = this.clock * 34, a = this.shake;
        fwd = Q.rotate(Q.euler(a * Math.sin(t) * 0.6, a * Math.sin(t * 1.31 + 1), 0), fwd);
        up = Q.rotate(Q.axis(fwd, a * 0.7 * Math.sin(t * 0.83 + 2)), up);
      }
      const right = V.norm(V.cross(fwd, Math.abs(V.dot(fwd, up)) > 0.999 ? [0, 0, -1] : up));
      return { eye, fwd, right, up: V.cross(right, fwd), fov, near };
    }

    /** Onde um ponto do mundo aparece na tela, de 0 a 1, ou null se está atrás. */
    project(p, aspect) {
      const c = this.view(0.1), d = V.sub(p, c.eye), z = V.dot(d, c.fwd);
      if (z < 0.1) return null;
      const t = Math.tan(c.fov / 2);
      return [0.5 + 0.5 * V.dot(d, c.right) / (z * t * aspect), 0.5 - 0.5 * V.dot(d, c.up) / (z * t), z];
    }
  }

  LUA.CameraRig = CameraRig;
})();
