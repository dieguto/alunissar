// PROTOTYPE - NOT FOR PRODUCTION
// Matemática do jogo. Convenções, válidas em todo lugar:
//   metros, segundos, radianos; mão direita; +Y para cima; a frente de um corpo é -Z e a direita é +X.
//   yaw > 0 vira para a esquerda, pitch > 0 levanta a frente, roll > 0 deita para a esquerda.
//   Quatérnios são [x, y, z, w]. Matrizes 4x4 ficam em coluna, como o WebGL espera.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math = {};

  M.TAU = Math.PI * 2;
  M.DEG = Math.PI / 180;

  // ---- escalares -------------------------------------------------------------------------------
  M.clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  M.sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
  M.lerp = (a, b, t) => a + (b - a) * t;
  M.unlerp = (a, b, x) => (x - a) / (b - a);
  /** smoothstep; aceita e0 > e1 para descer. */
  M.smooth = (e0, e1, x) => {
    const t = M.sat((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  M.mod = (x, n) => x - n * Math.floor(x / n);
  /** Aproxima a de b com constante de tempo independente da taxa de quadros. */
  M.damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
  /** Anda de a até b no máximo `step`. */
  M.toward = (a, b, step) => a < b ? Math.min(a + step, b) : Math.max(a - step, b);
  /** Menor diferença de ângulo b - a, em [-pi, pi). */
  M.angle = (a, b) => M.mod(b - a + Math.PI, M.TAU) - Math.PI;
  M.dampAngle = (a, b, rate, dt) => a + M.angle(a, b) * (1 - Math.exp(-rate * dt));
  /** Menor deslocamento de a até b em um mundo que se repete a cada `size` metros. */
  M.wrapDelta = (a, b, size) => M.mod(b - a + size / 2, size) - size / 2;

  // ---- acaso com semente -----------------------------------------------------------------------
  /** Mistura três inteiros em um uint32 bem espalhado (final do murmur3). */
  M.hash = (a, b, c) => {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  };
  M.hash01 = (a, b, c) => M.hash(a, b, c) / 4294967296;

  /** Gerador mulberry32: pequeno, rápido e igual em qualquer máquina. */
  M.Rng = class {
    constructor(seed) { this.s = seed >>> 0; }

    next() {
      let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return a + Math.floor((b - a + 1) * this.next()); }
    chance(p) { return this.next() < p; }
    pick(list) { return list[Math.floor(this.next() * list.length)]; }
    /** Normal aproximada pela soma de três uniformes, em torno de 0 com desvio ~1. */
    gauss() { return (this.next() + this.next() + this.next() - 1.5) * 2; }
  };

  /**
   * Ruído de gradiente 2D que se repete. A repetição é o que deixa a Lua dar a volta sem emenda.
   * @returns {function(number, number, number): number} (x, y, período em células) -> cerca de [-1, 1]
   */
  M.makeNoise = function (seed) {
    const SIZE = 1024;
    const rng = new M.Rng(seed);
    const perm = new Uint16Array(SIZE * 2);
    const gx = new Float64Array(SIZE);
    const gy = new Float64Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      perm[i] = i;
      const a = rng.next() * M.TAU;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    for (let i = SIZE - 1; i > 0; i--) {
      const j = rng.int(0, i), t = perm[i];
      perm[i] = perm[j];
      perm[j] = t;
    }
    for (let i = 0; i < SIZE; i++) perm[i + SIZE] = perm[i];
    return function (x, y, period) {
      const fx = Math.floor(x);
      const fy = Math.floor(y);
      const u = x - fx;
      const v = y - fy;
      const x0 = ((fx % period) + period) % period, y0 = ((fy % period) + period) % period;
      const x1 = x0 + 1 === period ? 0 : x0 + 1, y1 = y0 + 1 === period ? 0 : y0 + 1;
      const px0 = perm[x0 & 1023], px1 = perm[x1 & 1023];
      const a = perm[px0 + (y0 & 1023)];
      const b = perm[px1 + (y0 & 1023)];
      const c = perm[px0 + (y1 & 1023)];
      const d = perm[px1 + (y1 & 1023)];
      const su = u * u * u * (u * (u * 6 - 15) + 10), sv = v * v * v * (v * (v * 6 - 15) + 10);
      const n00 = gx[a] * u + gy[a] * v, n10 = gx[b] * (u - 1) + gy[b] * v;
      const n01 = gx[c] * u + gy[c] * (v - 1), n11 = gx[d] * (u - 1) + gy[d] * (v - 1);
      const top = n00 + (n10 - n00) * su, bottom = n01 + (n11 - n01) * su;
      return (top + (bottom - top) * sv) * 1.5;
    };
  };

  // ---- vetores de três componentes ---------------------------------------------------------------
  const V = LUA.v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    /** a + b * s */
    mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: a => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    damp: (a, b, rate, dt) => V.lerp(a, b, 1 - Math.exp(-rate * dt)),
    /** Tira de `a` a parte ao longo do vetor unitário `n`. */
    reject: (a, n) => V.mad(a, n, -V.dot(a, n)),
    /** Limita o comprimento. */
    limit: (a, max) => {
      const l = V.len(a);
      return l > max ? V.mul(a, max / l) : a;
    },
  };

  // ---- quatérnios --------------------------------------------------------------------------------
  const Q = LUA.quat = {
    id: () => [0, 0, 0, 1],
    axis: (n, a) => {
      const s = Math.sin(a / 2);
      return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)];
    },
    x: a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)],
    y: a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)],
    z: a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)],
    /** Aplica b e depois a, como matrizes: (a * b) v = a (b v). */
    mul: (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ],
    /** Multiplica vários na ordem escrita. */
    chain: (...list) => list.reduce(Q.mul),
    conj: q => [-q[0], -q[1], -q[2], q[3]],
    norm: q => {
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    },
    /** Gira o vetor v. */
    rotate: (q, v) => {
      const [x, y, z, w] = q;
      const tx = 2 * (y * v[2] - z * v[1]);
      const ty = 2 * (z * v[0] - x * v[2]);
      const tz = 2 * (x * v[1] - y * v[0]);
      return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
    },
    /** Rotação de corpo a partir de yaw, pitch e roll. */
    euler: (yaw, pitch = 0, roll = 0) => Q.mul(Q.mul(Q.y(yaw), Q.x(pitch)), Q.z(roll)),
    /** Menor rotação que leva o unitário a até o unitário b. */
    between: (a, b) => {
      const d = V.dot(a, b);
      if (d < -0.999999) {
        const n = V.norm(V.cross(Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], a));
        return [n[0], n[1], n[2], 0];
      }
      const c = V.cross(a, b);
      return Q.norm([c[0], c[1], c[2], 1 + d]);
    },
    /** Rotação cujos eixos locais X, Y e Z apontam para os vetores dados (ortonormais). */
    basis: (x, y, z) => {
      const t = x[0] + y[1] + z[2];
      if (t > 0) {
        const s = Math.sqrt(t + 1) * 2;
        return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
      }
      if (x[0] > y[1] && x[0] > z[2]) {
        const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
        return [s / 4, (x[1] + y[0]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
      }
      if (y[1] > z[2]) {
        const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
        return [(x[1] + y[0]) / s, s / 4, (y[2] + z[1]) / s, (z[0] - x[2]) / s];
      }
      const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
      return [(z[0] + x[2]) / s, (y[2] + z[1]) / s, s / 4, (x[1] - y[0]) / s];
    },
    /**
     * Rotação de um osso que em repouso aponta para -Y: leva -Y até `dir` e mantém -Z o mais perto possível de
     * `front`.
     */
    aimDown: (dir, front) => {
      const y = V.mul(V.norm(dir), -1), f = V.norm(V.reject(front, y)), z = V.mul(f, -1);
      return Q.basis(V.cross(y, z), y, z);
    },
    /**
     * Igual, mas mantém +X perto de `side`: para joelhos e cotovelos, que dobram em volta dele e podem apontar para
     * a frente.
     */
    aimHinge: (dir, side) => {
      const y = V.mul(V.norm(dir), -1), x = V.norm(V.reject(side, y));
      return Q.basis(x, y, V.cross(x, y));
    },
    slerp: (a, b, t) => {
      let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
      if (d < 0) {
        d = -d;
        s = -1;
      }
      if (d > 0.9995) {
        return Q.norm([
          a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t,
          a[3] + (b[3] * s - a[3]) * t,
        ]);
      }
      const th = Math.acos(d);
      const si = Math.sin(th);
      const ka = Math.sin((1 - t) * th) / si;
      const kb = Math.sin(t * th) / si * s;
      return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb];
    },
    damp: (a, b, rate, dt) => Q.slerp(a, b, 1 - Math.exp(-rate * dt)),
    /** Avança a orientação q com a velocidade angular w (rad/s, no mundo) por dt segundos. */
    spin: (q, w, dt) => {
      const l = V.len(w);
      return l < 1e-9 ? q : Q.norm(Q.mul(Q.axis(V.mul(w, 1 / l), l * dt), q));
    },
  };

  // ---- matrizes 4x4 ------------------------------------------------------------------------------
  const M4 = LUA.mat4 = {
    id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    /** Rotação q, escala s (número ou [x, y, z]) e posição t. */
    trs: (t, q = [0, 0, 0, 1], s = 1) => {
      const [x, y, z, w] = q;
      const sx = s.length ? s[0] : s;
      const sy = s.length ? s[1] : s;
      const sz = s.length ? s[2] : s;
      return [
        (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
        2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
        2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
        t[0], t[1], t[2], 1];
    },
    mul: (a, b) => {
      const o = new Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2]
            + a[12 + r] * b[c * 4 + 3];
        }
      }
      return o;
    },
    point: (m, p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ],
    dir: (m, d) => [
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
    ],
    /** Perspectiva com plano distante no infinito. `fov` é o ângulo vertical. */
    perspective: (fov, aspect, near) => {
      const f = 1 / Math.tan(fov / 2);
      return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -2 * near, 0];
    },
    /** Só a rotação de mundo para câmera: a cena é desenhada relativa ao olho. */
    viewRot: (right, up, fwd) => [
      right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, 0, 0, 0, 1,
    ],
  };
})();
