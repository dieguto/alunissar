// PROTOTYPE - NOT FOR PRODUCTION
// Bandeira fincada na Lua. O pano é uma grade de pontos com integração de Verlet e distâncias fixas entre
// vizinhos. Sem ar não há arrasto: depois de mexida ela balança por muito tempo e só para pelo atrito do
// próprio tecido. Como as da Apollo, tem uma vareta em cima para ficar aberta e um pano um pouco mais largo
// que a vareta, que por isso cai em ondas.
//
// Origem no chão, eixos do mundo; a vareta aponta para +X girado por `yaw`.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, DEG, clamp, sat, lerp, smooth } = M;

  // muitos passos curtos com poucas correções: pelo mesmo custo, o pano estica dez vezes menos
  const NX = 25, NY = 16, STEP = 1 / 480, ITERATIONS = 3;
  const POLE = { top: 2.08, radius: 0.0125, buried: 0.35 };
  const ROD_RADIUS = 0.008;
  const CLOTH = { height: 0.92, slack: 1.055, hang: 0.02 };
  // empurrões e abertura da vareta, em frações de PLANT_TIME
  const PLANT_TIME = 2.2, PUSH = [0.1, 0.46], SWING = [0.56, 0.9];
  const FADE = 0.28; // 1/s: atrito interno do tecido
  // um ponto preso a cada tantos, na vareta e no mastro
  const PIN_X = 4, PIN_Y = 5;

  /** Tecido: pontos ligados por distâncias. Só matemática, sem saber o que é uma bandeira. */
  class Cloth {
    /**
     * @param {number} nx pontos na largura
     * @param {number} ny na altura
     * @param {number} width
     * @param {number} height tamanho em repouso (m)
     */
    constructor(nx, ny, width, height) {
      const n = nx * ny;
      Object.assign(this, { nx, ny, n, width, height, speed: 0 });
      this.p = new Float64Array(n * 3);
      this.q = new Float64Array(n * 3);
      this.normal = new Float32Array(n * 3);
      this.free = new Uint8Array(n).fill(1);
      const a = [];
      const b = [];
      const rest = [];
      const pull = [];
      const push = [];
      const dx = width / (nx - 1);
      const dy = height / (ny - 1);
      const link = (i, j, k, l, stretch, squeeze) => {
        if (k < 0 || k >= nx || l >= ny) return;
        a.push(j * nx + i);
        b.push(l * nx + k);
        rest.push(Math.hypot((k - i) * dx, (l - j) * dy));
        pull.push(stretch);
        push.push(squeeze);
      };
      // trama segura firme quando estica e cede quando aperta; as ligações de dois em dois dão o corpo do náilon
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          link(i, j, i + 1, j, 1, 0.2);
          link(i, j, i, j + 1, 1, 0.2);
          link(i, j, i + 1, j + 1, 0.5, 0.02);
          link(i, j, i - 1, j + 1, 0.5, 0.02);
          link(i, j, i + 2, j, 0.2, 0.02);
          link(i, j, i, j + 2, 0.2, 0.02);
        }
      }
      this.a = Uint16Array.from(a, k => k * 3);
      this.b = Uint16Array.from(b, k => k * 3);
      this.rest2 = Float64Array.from(rest, d => d * d);
      this.pull = Float64Array.from(pull);
      this.push = Float64Array.from(push);
      this.shareA = new Float64Array(a.length).fill(0.5);
      this.shareB = new Float64Array(a.length).fill(0.5);
    }

    index(i, j) { return j * this.nx + i; }

    set(k, p) {
      this.p.set(p, k * 3);
      this.q.set(p, k * 3);
    }

    at(k) { return [this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]]; }

    /** Prende o ponto k em p; ele passa a mover os outros sem ser movido. */
    pin(k, p) {
      this.p.set(p, k * 3);
      if (!this.free[k]) return;
      this.free[k] = 0;
      for (let l = 0; l < this.a.length; l++) {
        const wa = this.free[this.a[l] / 3], wb = this.free[this.b[l] / 3], w = wa + wb || 1;
        this.shareA[l] = wa / w;
        this.shareB[l] = wb / w;
      }
    }

    /**
     * Um passo de tempo fixo.
     * @param {number} dt
     * @param {number} gravity
     * @param {number} fade atrito interno (1/s)
     * @param {number[]} wind aceleração de um jato de gás
     * @param {number} floor altura mínima
     * @param {number} [rounds] vezes que as distâncias são corrigidas
     */
    step(dt, gravity, fade, wind, floor, rounds = ITERATIONS) {
      const { p, q, free, normal } = this;
      const keep = Math.exp(-fade * dt);
      const g = gravity * dt * dt;
      const blow = wind && V.len(wind) > 0.01 ? V.norm(wind) : null;
      let fastest = 0;
      for (let k = 0, o = 0; k < this.n; k++, o += 3) {
        if (!free[k]) {
          q[o] = p[o];
          q[o + 1] = p[o + 1];
          q[o + 2] = p[o + 2];
          continue;
        }
        const vx = (p[o] - q[o]) * keep;
        const vy = (p[o + 1] - q[o + 1]) * keep;
        const vz = (p[o + 2] - q[o + 2]) * keep;
        q[o] = p[o];
        q[o + 1] = p[o + 1];
        q[o + 2] = p[o + 2];
        const face = blow
          ? 0.25 + 0.75 * Math.abs(normal[o] * blow[0] + normal[o + 1] * blow[1] + normal[o + 2] * blow[2])
          : 0;
        const w = face * dt * dt;
        p[o] += vx + (blow ? wind[0] * w : 0);
        p[o + 1] += vy - g + (blow ? wind[1] * w : 0);
        p[o + 2] += vz + (blow ? wind[2] * w : 0);
      }
      for (let r = 0; r < rounds; r++) this.relax(r & 1);
      for (let k = 0, o = 0; k < this.n; k++, o += 3) {
        if (p[o + 1] < floor) {
          p[o + 1] = floor;
          q[o] = lerp(q[o], p[o], 0.5);
          q[o + 2] = lerp(q[o + 2], p[o + 2], 0.5);
          q[o + 1] = floor;
        }
        if (free[k]) {
          fastest = Math.max(fastest, (p[o] - q[o]) ** 2 + (p[o + 1] - q[o + 1]) ** 2 + (p[o + 2] - q[o + 2]) ** 2);
        }
      }
      this.speed = Math.sqrt(fastest) / dt;
    }

    /**
     * Leva cada ligação de volta ao seu comprimento, uma vez.
     * @param {boolean|number} backwards percorre ao contrário, para o erro não ir todo para um lado
     */
    relax(backwards) {
      const { p, a, b, rest2, pull, push, shareA, shareB } = this;
      const count = a.length, dir = backwards ? -1 : 1;
      for (let c = 0, l = backwards ? count - 1 : 0; c < count; c++, l += dir) {
        const i = a[l], j = b[l];
        const x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2];
        // (d - r) / d sem raiz quadrada: vale para esticões pequenos, que são os únicos que existem aqui
        const d2 = x * x + y * y + z * z;
        const k = (d2 - rest2[l]) / (d2 + rest2[l]);
        const s = k > 0 ? k * pull[l] : k * push[l];
        const sa = s * shareA[l], sb = s * shareB[l];
        p[i] += x * sa;
        p[i + 1] += y * sa;
        p[i + 2] += z * sa;
        p[j] -= x * sb;
        p[j + 1] -= y * sb;
        p[j + 2] -= z * sb;
      }
    }

    /** Recalcula as normais. */
    shade() {
      const { nx, ny, p, normal } = this;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const l = this.index(Math.max(i - 1, 0), j) * 3;
        const r = this.index(Math.min(i + 1, nx - 1), j) * 3;
        const u = this.index(i, Math.max(j - 1, 0)) * 3;
        const d = this.index(i, Math.min(j + 1, ny - 1)) * 3;
        const o = this.index(i, j) * 3;
        const ax = p[r] - p[l];
        const ay = p[r + 1] - p[l + 1];
        const az = p[r + 2] - p[l + 2];
        const bx = p[u] - p[d];
        const by = p[u + 1] - p[d + 1];
        const bz = p[u + 2] - p[d + 2];
        const x = ay * bz - az * by;
        const y = az * bx - ax * bz;
        const z = ax * by - ay * bx;
        const s = Math.hypot(x, y, z) || 1;
        normal[o] = x / s;
        normal[o + 1] = y / s;
        normal[o + 2] = z / s;
      }
    }

    /** Maior esticão da trama em relação ao repouso (0,05 = 5%). */
    get stretch() {
      let worst = 0;
      for (let l = 0; l < this.a.length; l++) {
        if (this.pull[l] !== 1) continue;
        const length = V.dist(this.at(this.a[l] / 3), this.at(this.b[l] / 3));
        worst = Math.max(worst, length / Math.sqrt(this.rest2[l]) - 1);
      }
      return worst;
    }
  }

  LUA.Cloth = Cloth;

  class Flag {
    /** Segundos do gesto de fincar: três empurrões e a vareta abre. */
    static get PLANT_TIME() { return PLANT_TIME; }
    static get STEP() { return STEP; }
    static get GRID() { return { nx: NX, ny: NY }; }

    /**
     * @param {{pos: number[], yaw: number, design?: number, seed?: number, by?: string, standing?: boolean}} o
     *   standing: já estava fincada antes (partida salva), então nasce aberta e quase parada
     */
    constructor({ pos, yaw, design = 0, seed = 1, by = 'astronaut', standing = false }) {
      const ratio = LUA.flagDesigns[design].ratio, width = CLOTH.height * ratio, rng = new M.Rng(seed);
      Object.assign(this, {
        pos,
        yaw,
        design,
        seed,
        by,
        width,
        rod: width / CLOTH.slack,
        age: standing ? PLANT_TIME : 0,
        asleep: false,
        version: 0,
        wind: [0, 0, 0],
        fall: null,
        still: 0,
        left: 0,
      });
      // ninguém finca no prumo
      this.lean = Q.euler(rng.range(-0.03, 0.03), rng.range(-0.035, 0.035), rng.range(-0.035, 0.035));
      this.cloth = new Cloth(NX, NY, width, CLOTH.height);
      this.arrange(rng);
      this.pinAll();
      // assenta as dobras antes de aparecer
      for (let i = 0; i < 360; i++) this.cloth.step(STEP, 0.6, 12, null, 0.01);
      this.cloth.shade();
    }

    /** Posição inicial do pano: juntado ao longo da vareta dobrada, com pregas sorteadas. */
    arrange(rng) {
      const across = Q.rotate(Q.y(this.yaw), [0, 0, 1]);
      const wave = Array.from({ length: 5 }, () => [
        rng.range(1.5, 5), rng.range(0.5, 3), rng.next() * TAU, rng.range(0.3, 1),
      ]);
      const top = this.poleTop();
      const bottom = this.onPole(POLE.top - CLOTH.height);
      const open = this.swing();
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const u = i / (NX - 1);
        const v = j / (NY - 1);
        const rod = V.sub(this.onRod(u * this.rod), top);
        const pole = V.sub(bottom, top);
        let ripple = 0;
        for (const [a, b, c, d] of wave) ripple += d * Math.sin(u * a * TAU + v * b * TAU + c);
        const shut = V.add(top, V.add(V.mul(rod, Math.max(0.12, u)), V.mul(pole, Math.max(0, v - u) * 0.9)));
        const wide = V.add(this.onRod(u * this.rod), V.mul(pole, v * 0.99));
        this.cloth.set(
          this.cloth.index(i, j),
          V.mad(V.lerp(shut, wide, open), across, ripple * 0.02 * Math.min(1, u * 5) * (0.3 + v))
        );
      }
    }

    // ---- mastro e vareta ------------------------------------------------------------------------------
    /** Fração do gesto, de 0 a 1. */
    get progress() { return sat(this.age / PLANT_TIME); }
    get planted() { return this.progress >= PUSH[0] + PUSH[1]; }
    get done() { return this.age >= PLANT_TIME; }

    /** Quanto o mastro ainda está para fora do lugar (m): desce em três empurrões. */
    get rise() {
      const k = sat((this.progress - PUSH[0]) / PUSH[1]) * 3, n = Math.min(Math.floor(k), 2);
      return POLE.buried * (1 - (n + smooth(0, 0.5, k - n)) / 3);
    }

    /** Quantos dos três empurrões já entraram no chão. */
    get pushes() { return Math.floor(sat((this.progress - PUSH[0]) / PUSH[1]) * 3 + 0.5); }

    /** Abertura da vareta: 0 dobrada para baixo, 1 na horizontal. */
    swing() {
      const k = sat((this.progress - SWING[0]) / (SWING[1] - SWING[0]));
      return k * k * (3 - 2 * k);
    }

    tilt() { return this.fall ? Q.mul(Q.axis(this.fall.axis, this.fall.angle), this.lean) : this.lean; }
    /** Ponto do mastro a `h` metros do chão. */
    onPole(h) { return Q.rotate(this.tilt(), [0, h + this.rise, 0]); }
    poleTop() { return this.onPole(POLE.top); }

    /** Ponto da vareta a `s` metros do mastro. */
    onRod(s) {
      const a = lerp(-87 * DEG, 0.6 * DEG, this.swing());
      return V.add(
        this.poleTop(), Q.rotate(Q.mul(this.tilt(), Q.y(this.yaw)), [s * Math.cos(a), s * Math.sin(a), 0])
      );
    }

    /** Onde as mãos seguram, no mundo: [esquerda, direita]. A direita acompanha a vareta quando ela abre. */
    grips() {
      const k = smooth(SWING[0] - 0.02, SWING[0] + 0.08, this.progress);
      const right = V.lerp(this.onPole(1.3), this.onRod(0.3), k);
      return [V.add(this.pos, this.onPole(1.03)), V.add(this.pos, right)];
    }

    pinAll() {
      const c = this.cloth;
      for (let i = 0; i < NX; i += PIN_X) {
        c.pin(c.index(i, 0), V.add(this.onRod(this.rod * i / (NX - 1)), [0, -CLOTH.hang, 0]));
      }
      // a bainha fica com uma folga
      for (let j = PIN_Y; j < NY; j += PIN_Y) {
        c.pin(c.index(0, j), this.onPole(POLE.top - CLOTH.hang - CLOTH.height * 0.985 * j / (NY - 1)));
      }
    }

    /** Derruba: o jato do motor faz com ela o que fez com a da Apollo 11. @param {number[]} away direção do tombo */
    knock(away) {
      if (this.fall || !this.done) return false;
      const d = V.norm([away[0], 0, away[2]]);
      this.fall = { axis: [d[2], 0, -d[0]], angle: 0.02, rate: 0.35 };
      this.asleep = false;
      return true;
    }

    /**
     * Avança o gesto, o tombo e o pano. Bandeira parada dorme e não custa nada.
     * @param {number} dt
     * @param {number} gravity
     */
    update(dt, gravity) {
      const blown = V.len(this.wind) > 0.05;
      if (blown) {
        this.asleep = false;
        this.still = 0;
      }
      if (this.asleep) {
        this.age += dt;
        return;
      }
      this.left = Math.min(this.left + dt, 0.05);
      for (; this.left >= STEP; this.left -= STEP) {
        this.age += STEP;
        const f = this.fall;
        // haste tombando em volta do pé: 3g/2L
        if (f && f.angle < 1.49) {
          f.rate += (1.5 * gravity / POLE.top * Math.sin(f.angle)) * STEP;
          f.angle += f.rate * STEP;
          if (f.angle >= 1.49) {
            f.angle = 1.49;
            f.rate = 0;
          }
        }
        this.pinAll();
        this.cloth.step(
          STEP, gravity, FADE + (this.still > 25 ? 1.5 : 0), blown ? this.wind : null, 0.012,
          this.done ? ITERATIONS : ITERATIONS * 2
        );
        if (this.done && (!f || f.angle >= 1.49)) this.still += STEP;
      }
      this.cloth.shade();
      this.version++;
      if (this.still > 1.5 && this.cloth.speed < 0.006 || this.still > 45) this.asleep = true;
    }
  }

  LUA.Flag = Flag;

  // ---- geometria para a placa: pano, mastro e vareta em um vetor só ----------------------------------------------
  const FLOATS = 9, TUBES = 2, TUBE_RINGS = 7, SIDES = 8; // mastro e vareta: dois tubos de sete anéis
  /** Vértices de uma bandeira, relativos ao pé: posição, normal, uv e material (0 pano, 1 metal). */
  LUA.flagGeometry = function (flag, out) {
    const c = flag.cloth;
    let o = 0;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++, o += FLOATS) {
        const k = c.index(i, j) * 3;
        for (let a = 0; a < 3; a++) {
          out[o + a] = c.p[k + a];
          out[o + 3 + a] = c.normal[k + a];
        }
        out[o + 6] = i / (NX - 1);
        out[o + 7] = j / (NY - 1);
        out[o + 8] = 0;
      }
    }
    const tube = (from, to, r) => { // sete anéis: fecho, corpo e uma bolinha na ponta
      const d = V.norm(V.sub(to, from));
      const x = V.norm(V.cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const y = V.cross(d, x);
      const l = V.dist(from, to);
      for (const [s, w] of [
        [0, 1], [l * 0.5, 1], [l - r * 2, 1], [l - r * 1.8, 1.7], [l, 2], [l + r * 1.6, 1.5], [l + r * 2.2, 0.05],
      ]) {
        for (let i = 0; i < SIDES; i++, o += FLOATS) {
          const a = TAU * i / SIDES;
          const n = V.add(V.mul(x, Math.cos(a)), V.mul(y, Math.sin(a)));
          const p = V.add(V.mad(from, d, s), V.mul(n, r * w));
          for (let q = 0; q < 3; q++) {
            out[o + q] = p[q];
            out[o + 3 + q] = n[q];
          }
          out[o + 6] = out[o + 7] = 0;
          out[o + 8] = 1;
        }
      }
    };
    tube(flag.onPole(-POLE.buried), flag.poleTop(), POLE.radius);
    tube(flag.onRod(-0.03), flag.onRod(flag.rod + 0.01), ROD_RADIUS);
    return out;
  };
  const VERTS = NX * NY + TUBES * TUBE_RINGS * SIDES;

  /** Triângulos, iguais para todas as bandeiras; os `clothCount` primeiros índices são do pano. */
  LUA.flagIndex = function () {
    const index = [];
    for (let j = 0; j < NY - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i, c = a + NX;
        index.push(a, c, c + 1, a, c + 1, a + 1);
      }
    }
    const clothCount = index.length;
    for (let t = 0; t < TUBES; t++) {
      const base = NX * NY + t * TUBE_RINGS * SIDES;
      for (let r = 0; r < TUBE_RINGS - 1; r++) for (let i = 0; i < SIDES; i++) {
        const a = base + r * SIDES + i, b = base + r * SIDES + (i + 1) % SIDES;
        index.push(a, b, b + SIDES, a, b + SIDES, a + SIDES);
      }
    }
    return { index: Uint16Array.from(index), clothCount, floats: VERTS * FLOATS };
  };
})();
