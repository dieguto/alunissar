// PROTOTYPE - NOT FOR PRODUCTION
// Bandeira fincada na Lua. O pano é uma grade de pontos com integração de Verlet e distâncias fixas entre
// vizinhos. Sem ar não há arrasto: depois de mexida ela balança por muito tempo e só para pelo atrito do
// próprio tecido. Como as da Apollo, tem uma vareta em cima para ficar aberta e um pano um pouco mais largo
// que a vareta, que por isso cai em ondas.
//
// Ela também pode ser arrancada, levada nas costas de alguém, arremessada, largada no chão e fincada de novo. O pano não
// sabe de nada disso: o mastro muda de lugar, os pontos presos vão junto e os soltos ficam para trás, como devem.
//
// Os pontos do pano são relativos ao pé do mastro (`pos`), com os eixos do mundo; a vareta aponta para +X girado
// por `yaw`.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, DEG, sat, lerp, smooth } = M;

  // muitos passos curtos com poucas correções: pelo mesmo custo, o pano estica dez vezes menos. Num golpe do mastro as
  // correções continuam até o esticão baixar de TAUT, no máximo MOST vezes
  const NX = 25, NY = 16, STEP = 1 / 480, ITERATIONS = 2, TAUT = 0.05, MOST = 10;
  // buried: parte que fica enterrada · carried: de onde o mastro começa quando vai nas costas, sem o encaixe do chão
  const POLE = { top: 2.08, radius: 0.0125, buried: 0.35, carried: 0.33 };
  const ROD_RADIUS = 0.008;
  const CLOTH = { height: 0.92, slack: 1.055, hang: 0.02 };
  // empurrões e abertura da vareta, em frações de PLANT_TIME
  const PLANT_TIME = 2.2, PUSH = [0.1, 0.46], SWING = [0.56, 0.9];
  const AGAIN = 0.6;   // fração do gesto que basta para quem já está com a vareta aberta
  // s para passar de um apoio a outro. stick: a ponta que chega voando entra no chão
  const HAND_OVER = { take: 0.45, plant: 0.3, drop: 0.35, toss: 0.14, stick: 0.08 };
  const FADE = 0.28;   // 1/s: atrito interno do tecido
  const FLAT = 1.49;   // rad que o mastro tomba até a vareta encostar no chão, se ele for plano
  const ABOVE = 0.012; // m do pano até o pó: colados, os dois disputariam os mesmos pixels
  const REST = [0.35, 0.7, 1]; // frações da haste em que se confere se o chão a segura
  // um ponto preso a cada tantos, na vareta e no mastro
  const PIN_X = 4, PIN_Y = 5;
  const GIVE = 1.01;   // folga das rédeas do pano
  // jeitos de nascer dobrada, por tamanho de pano. SETTLE: s, gravidade e atrito com que as pregas assentam
  const FOLDS = 4, SETTLE = { time: 0.75, gravity: 0.6, fade: 12 };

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
      Object.assign(this, { nx, ny, n, width, height, speed: 0, strain: 0 });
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
     * Duas rédeas de cada ponto solto: até o ponto preso mais perto na borda de cima e até o da borda do mastro, no
     * comprimento que o tecido tem entre eles. Quem corre com a bandeira puxa o pano com força, e as correções de
     * vizinho em vizinho demorariam a chegar à ponta: a rédea segura direto ("Long Range Attachments", Kim e outros,
     * 2012). Chamar depois de prender os pontos.
     */
    tether() {
      const { nx, ny, free } = this, dx = this.width / (nx - 1), dy = this.height / (ny - 1), rows = [];
      const pins = [...free.keys()].filter(k => !free[k]), edges = [k => k < nx, k => k % nx === 0].map(on => pins.filter(on));
      for (let k = 0; k < this.n; k++) {
        if (!free[k]) continue;
        const far = m => Math.hypot((k % nx - m % nx) * dx, (Math.floor(k / nx) - Math.floor(m / nx)) * dy);
        for (const edge of edges) {
          const pin = edge.reduce((a, b) => far(b) < far(a) ? b : a);
          rows.push([k * 3, pin * 3, far(pin) * GIVE]);
        }
      }
      this.leash = {
        point: Uint16Array.from(rows, r => r[0]), pin: Uint16Array.from(rows, r => r[1]),
        long: Float64Array.from(rows, r => r[2]),
      };
    }

    /** Traz de volta quem passou do comprimento da rédea. */
    rein() {
      const { p, leash: { point, pin, long } } = this;
      for (let l = 0; l < long.length; l++) {
        const o = point[l], m = pin[l], x = p[o] - p[m], y = p[o + 1] - p[m + 1], z = p[o + 2] - p[m + 2];
        const d2 = x * x + y * y + z * z;
        if (d2 <= long[l] * long[l]) continue;
        const k = long[l] / Math.sqrt(d2) - 1;
        p[o] += x * k;
        p[o + 1] += y * k;
        p[o + 2] += z * k;
      }
    }

    /**
     * Um passo de tempo fixo.
     * @param {number} dt
     * @param {number} gravity
     * @param {number} fade atrito interno (1/s)
     * @param {number[]} wind aceleração de um jato de gás
     * @param {number} floor altura mínima
     * @param {number} [rounds] vezes que as distâncias são corrigidas, no mínimo
     * @param {Float64Array|null} [relief] quanto o chão embaixo de cada ponto está acima de `floor`
     */
    step(dt, gravity, fade, wind, floor, rounds = ITERATIONS, relief = null) {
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
      for (let r = 0; r < rounds || r < MOST && this.strain > TAUT; r++) {
        this.rein();
        this.relax(r & 1);
      }
      for (let k = 0, o = 0; k < this.n; k++, o += 3) {
        const low = relief ? floor + relief[k] : floor;
        if (p[o + 1] < low) {
          p[o + 1] = low;
          q[o] = lerp(q[o], p[o], 0.5);
          q[o + 2] = lerp(q[o + 2], p[o + 2], 0.5);
          q[o + 1] = low;
        }
        if (free[k]) {
          fastest = Math.max(fastest, (p[o] - q[o]) ** 2 + (p[o + 1] - q[o + 1]) ** 2 + (p[o + 2] - q[o + 2]) ** 2);
        }
      }
      this.speed = Math.sqrt(fastest) / dt;
    }

    /**
     * Leva cada ligação de volta ao seu comprimento, uma vez, e anota em `strain` o maior esticão da trama que achou.
     * @param {boolean|number} backwards percorre ao contrário, para o erro não ir todo para um lado
     */
    relax(backwards) {
      const { p, a, b, rest2, pull, push, shareA, shareB } = this;
      const count = a.length, dir = backwards ? -1 : 1;
      let worst = 0;
      for (let c = 0, l = backwards ? count - 1 : 0; c < count; c++, l += dir) {
        const i = a[l], j = b[l];
        const x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2];
        // (d - r) / d sem raiz quadrada: vale para esticões pequenos, que são os únicos que existem aqui
        const d2 = x * x + y * y + z * z;
        const k = (d2 - rest2[l]) / (d2 + rest2[l]);
        if (k > worst && pull[l] === 1) worst = k;
        const s = k > 0 ? k * pull[l] : k * push[l];
        const sa = s * shareA[l], sb = s * shareB[l];
        p[i] += x * sa;
        p[i + 1] += y * sa;
        p[i + 2] += z * sa;
        p[j] -= x * sb;
        p[j + 1] -= y * sb;
        p[j + 2] -= z * sb;
      }
      this.strain = worst;
    }

    /**
     * Outro pano com a mesma forma, girado. A trama, as rédeas e quem está preso são os mesmos: só os pontos são dele.
     * @param {number[]} turn @param {number} side -1: antes de girar, vira a imagem no espelho do plano da vareta
     */
    copy(turn, side) {
      const twin = Object.assign(Object.create(Cloth.prototype), this, { normal: new Float32Array(this.n * 3) });
      for (const key of ['p', 'q']) {
        const from = this[key], to = twin[key] = new Float64Array(from.length);
        for (let o = 0; o < to.length; o += 3) to.set(Q.rotate(turn, [from[o], from[o + 1], from[o + 2] * side]), o);
      }
      twin.shade();
      return twin;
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

  /** Panos já dobrados, de que toda bandeira nova leva uma cópia: assentar as pregas custa 50 ms, sete quadros a 144 Hz. */
  const pressed = new Map();

  class Flag {
    /** Segundos do gesto de fincar: três empurrões e a vareta abre. */
    static get PLANT_TIME() { return PLANT_TIME; }
    static get STEP() { return STEP; }
    static get GRID() { return { nx: NX, ny: NY }; }
    static get POLE() { return POLE; }

    /**
     * Encaixe nas costas de alguém.
     * @param {number[]} at onde a ponta de baixo do mastro fica presa @param {number[]} q rotação do mastro
     */
    static mount(at, q) { return { pos: V.sub(at, Q.rotate(q, [0, POLE.carried, 0])), q }; }

    /**
     * O tombo de um mastro para o lado `d` (unitário, na horizontal): o eixo, e quanto ele torce até a vareta ficar de
     * lado. Apontada para baixo ela entraria no chão. hand: 1 se a vareta deita no rumo do eixo, -1 se no contrário ·
     * flat: rad em que ele encosta no chão.
     */
    static tumble(yaw, d) {
      const axis = [d[2], 0, -d[0]], side = Math.atan2(-axis[2], axis[0]);
      const [a, b] = [M.angle(yaw, side), M.angle(yaw, side + Math.PI)], hand = Math.abs(a) < Math.abs(b) ? 1 : -1;
      return { axis, hand, twist: hand > 0 ? a : b, flat: FLAT, laid: false };
    }

    /** Rumo da vareta de quem já tombou `angle` radianos. */
    static heading(yaw, { twist, angle, flat }) { return yaw + twist * smooth(0.1, flat, angle); }

    /** Rotação de um mastro tombado `angle` radianos para o lado `d`. */
    static toppled(yaw, d, angle) {
      const fall = { ...Flag.tumble(yaw, d), angle };
      return Q.mul(Q.axis(fall.axis, angle), Q.y(Flag.heading(yaw, fall)));
    }

    /**
     * @param {{pos: number[], yaw: number, design?: number, seed?: number, by?: string, standing?: boolean}} o
     *   standing: já estava fincada antes (partida salva), então nasce aberta e quase parada
     */
    constructor({ pos, yaw, design = 0, seed = 1, by = 'astronaut', standing = false }) {
      const ratio = LUA.flagDesigns[design].ratio, width = CLOTH.height * ratio, rng = new M.Rng(seed);
      Object.assign(this, {
        pos: pos.slice(),
        foot: pos.slice(),
        ground: pos[1],
        held: null,
        glide: null,
        tug: null,
        flight: null,
        /** O último chão em que ela cravou ou bateu vindo do alto, até alguém fazer a poeira. */
        struck: null,
        open: standing,
        tail: -POLE.buried,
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
      this.lean = this.upright = Q.euler(rng.range(-0.03, 0.03), rng.range(-0.035, 0.035), rng.range(-0.035, 0.035));
      this.base = this.goal();
      this.q = this.base.q;
      this.dress(standing);
    }

    /** Veste o mastro com um pano novo, de pregas já assentadas. @param {boolean} open com a vareta aberta */
    dress(open) {
      const fold = this.seed % FOLDS;
      this.cloth = Flag.press(this.width, open, fold >> 1).copy(this.q, fold & 1 ? -1 : 1);
    }

    /**
     * Deixa prontos os panos de um desenho, fechados e abertos, para nenhum ser feito no meio do jogo.
     * @param {number} design índice em LUA.flagDesigns
     */
    static fold(design) {
      const width = CLOTH.height * LUA.flagDesigns[design].ratio;
      for (const open of [false, true]) for (let k = 0; k < FOLDS / 2; k++) Flag.press(width, open, k);
    }

    /**
     * Um pano com as pregas assentadas, num mastro a prumo no zero e com a vareta para +X.
     * @param {number} width @param {boolean} open com a vareta já aberta @param {number} fold qual das dobras
     * @returns {Cloth} o molde: não mexer nele, só copiar
     */
    static press(width, open, fold) {
      const key = [width, open, fold].join();
      if (!pressed.has(key)) {
        const mould = Object.assign(Object.create(Flag.prototype), {
          q: Q.id(), rod: width / CLOTH.slack, open, age: open ? PLANT_TIME : 0, cloth: new Cloth(NX, NY, width, CLOTH.height),
        });
        mould.arrange(new M.Rng(Math.round(width * 1000) + fold));
        mould.pinAll();
        mould.cloth.tether();
        for (let t = 0; t < SETTLE.time; t += STEP) mould.cloth.step(STEP, SETTLE.gravity, SETTLE.fade, null, ABOVE);
        pressed.set(key, mould.cloth);
      }
      return pressed.get(key);
    }

    /** Posição inicial do pano: juntado ao longo da vareta dobrada, com pregas sorteadas. */
    arrange(rng) {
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
          V.mad(V.lerp(shut, wide, open), [0, 0, 1], ripple * 0.02 * Math.min(1, u * 5) * (0.3 + v))
        );
      }
    }

    // ---- mastro e vareta ------------------------------------------------------------------------------
    /** Fração do gesto, de 0 a 1. Arrancar é o mesmo gesto de trás para a frente. */
    get progress() {
      return this.tug ? lerp(PUSH[0] + PUSH[1], PUSH[0], this.tug.t) : sat(this.age / PLANT_TIME);
    }
    get planted() { return this.progress >= PUSH[0] + PUSH[1]; }
    get done() { return !this.tug && this.age >= PLANT_TIME * (this.open ? AGAIN : 1); }
    /** Saiu do chão e está pronta para ir com quem arrancou. */
    get loose() { return !!this.tug && this.tug.t >= 1; }
    /** De pé, sem ninguém mexendo. */
    get standing() { return this.done && !this.held && !this.fall && !this.tug && !this.flight; }
    /** No jato de um motor. */
    get blown() { return V.len(this.wind) > 0.05; }

    /** Quanto o mastro ainda está para fora do lugar (m): desce em três empurrões. */
    get rise() {
      if (this.held) return 0;
      const k = sat((this.progress - PUSH[0]) / PUSH[1]) * 3, n = Math.min(Math.floor(k), 2);
      return POLE.buried * (1 - (n + smooth(0, 0.5, k - n)) / 3);
    }

    /** Quantos dos três empurrões já entraram no chão. */
    get pushes() { return Math.floor(sat((this.progress - PUSH[0]) / PUSH[1]) * 3 + 0.5); }

    /** Abertura da vareta: 0 dobrada para baixo, 1 na horizontal. */
    swing() {
      if (this.open) return 1;
      const k = sat((this.progress - SWING[0]) / (SWING[1] - SWING[0]));
      return k * k * (3 - 2 * k);
    }

    tilt() { return this.fall ? Q.mul(Q.axis(this.fall.axis, this.fall.angle), this.lean) : this.lean; }

    /** Rumo da vareta. */
    heading() { return this.fall ? Flag.heading(this.yaw, this.fall) : this.yaw; }

    /** Começa a tombar. @param {number[]} d direção, unitária e na horizontal */
    topple(d, angle, rate) { this.fall = { ...Flag.tumble(this.yaw, d), angle, rate }; }

    /**
     * Onde o mastro quer estar: com quem leva, no ar ou no chão.
     * @returns {{pos: number[], q: number[]}} pé do mastro e a rotação que leva +Y ao mastro e +X à vareta aberta
     */
    goal() {
      if (this.held) return this.held;
      if (this.flight) return this.flight.at(this.flight.t);
      return { pos: this.foot, q: Q.mul(this.tilt(), Q.y(this.heading())) };
    }

    /** Ponto do mastro a `h` metros do chão. */
    onPole(h) { return Q.rotate(this.q, [0, h + this.rise, 0]); }
    poleTop() { return this.onPole(POLE.top); }

    /** Ponto da vareta a `s` metros do mastro. */
    onRod(s) {
      const a = lerp(-87 * DEG, 0.6 * DEG, this.swing());
      return V.add(this.poleTop(), Q.rotate(this.q, [s * Math.cos(a), s * Math.sin(a), 0]));
    }

    /**
     * Vai deitar num chão torto: o mastro para no caimento dele, e gira sobre si mesmo até a vareta acompanhar o de lado.
     * @param {(x: number, z: number) => number} ground
     */
    lay(ground) {
      const f = this.fall, [x, y, z] = this.foot, { axis, hand } = f;
      /** Rad acima do horizonte em que uma haste, com a ponta em `from` e `height`, passa rente ao chão. */
      const rest = (from, way, height, long) => Math.max(...REST.map(k => {
        const r = long * k;
        return Math.atan2(ground(from[0] + way[0] * r, from[1] + way[1] * r) - height, r);
      }));
      const way = [-axis[2], axis[0]], slope = rest([x, z], way, y, POLE.top), r = POLE.top * Math.cos(slope);
      const roll = rest([x + way[0] * r, z + way[1] * r], [axis[0] * hand, axis[2] * hand], y + POLE.top * Math.sin(slope), this.rod);
      f.flat = FLAT - slope;
      f.twist += hand * roll;
      f.laid = true;
    }

    /** Quanto o chão embaixo de cada ponto do pano está acima do pé do mastro. */
    relief(ground) {
      const { cloth: { p, n }, pos } = this, low = this.lows = this.lows || new Float64Array(n);
      for (let k = 0, o = 0; k < n; k++, o += 3) low[k] = ground(pos[0] + p[o], pos[2] + p[o + 2]) - this.ground;
      return low;
    }

    /** Onde as mãos seguram, no mundo: [esquerda, direita]. A direita acompanha a vareta quando ela abre. */
    grips() {
      const k = this.open ? 0 : smooth(SWING[0] - 0.02, SWING[0] + 0.08, this.progress);
      const right = V.lerp(this.onPole(1.3), this.onRod(0.3), k);
      return [V.add(this.pos, this.onPole(1.03)), V.add(this.pos, right)];
    }

    pinAll() {
      const c = this.cloth, hang = Q.rotate(this.q, [0, -CLOTH.hang, 0]); // com o mastro, para valer também deitada e no ar
      for (let i = 0; i < NX; i += PIN_X) c.pin(c.index(i, 0), V.add(this.onRod(this.rod * i / (NX - 1)), hang));
      // a bainha fica com uma folga
      for (let j = PIN_Y; j < NY; j += PIN_Y) {
        c.pin(c.index(0, j), this.onPole(POLE.top - CLOTH.hang - CLOTH.height * 0.985 * j / (NY - 1)));
      }
    }

    // ---- ir embora com alguém e voltar ao chão ----------------------------------------------------------
    /** O apoio mudou: o mastro sai de onde está agora e chega ao novo em `time` segundos, com a barriga `side` no caminho. */
    shift(time, side = null) {
      const lift = this.rise;
      return () => {
        this.base = this.goal();
        this.glide = { pos: V.add(this.pos, Q.rotate(this.q, [0, lift - this.rise, 0])), q: this.q, k: 1, time, side };
        this.asleep = false;
        this.still = 0;
      };
    }

    /** Alguém começou a arrancar. @param {number} time s até sair do chão */
    pull(time) {
      this.tug = { t: 0, time };
      this.asleep = false;
    }

    /** Desistiram no meio: ela assenta de volta no buraco. */
    leave() { if (this.tug) this.tug.time = -0.3; }

    /**
     * Vai com alguém; chamar a cada quadro, depois de mover o corpo de quem leva.
     * @param {{pos: number[], q: number[], side?: number[]}} mount pé e rotação do mastro, no mundo, e quanto (m) ele
     * passa ao lado do corpo no caminho até lá @param {number} ground altura do chão embaixo @param {boolean} [fresh]
     * mudou de dono neste quadro
     */
    ride(mount, ground, fresh = !this.held) {
      const move = fresh && this.shift(HAND_OVER.take, mount.side);
      this.held = mount;
      this.ground = ground;
      this.tug = this.fall = this.flight = null;
      if (move) move();
    }

    /** Sai da mão de quem arremessa. @param {LUA.Toss} toss o voo inteiro, já resolvido */
    fly(toss) {
      const move = this.shift(HAND_OVER.toss);
      Object.assign(this, { flight: toss, held: null, tug: null, fall: null, age: PLANT_TIME });
      move();
    }

    /** O chão sob ela enquanto voa, e a chegada: crava, ou cai deitada se bateu em alguma coisa no caminho. */
    soar(dt) {
      const f = this.flight;
      f.t += dt;
      this.ground = f.ground(this.pos[0], this.pos[2]);
      if (f.t < f.time) return;
      const move = this.shift(f.stuck ? HAND_OVER.stick : HAND_OVER.drop);
      Object.assign(this, {
        flight: null, foot: f.to.slice(), ground: f.to[1], yaw: f.yaw, lean: f.stuck ? f.lean : Q.id(), struck: f.to,
      });
      if (!f.stuck) this.topple(f.way, f.angle, 0.6);
      move();
    }

    /** Finca de novo, já de vareta aberta: só os três empurrões. */
    again(pos, yaw) {
      const move = this.shift(HAND_OVER.plant);
      Object.assign(this, {
        foot: pos.slice(), ground: pos[1], yaw, lean: this.upright, held: null, fall: null, tug: null, age: 0,
      });
      move();
    }

    /** Cai das costas de quem levava. @param {number[]} pos no chão @param {number[]} dir para onde tomba */
    drop(pos, dir) {
      const move = this.shift(HAND_OVER.drop), d = V.norm([dir[0] || 0.01, 0, dir[2] || 0]);
      const rod = Q.rotate(this.q, [1, 0, 0]);
      Object.assign(this, {
        foot: pos.slice(), ground: pos[1], yaw: Math.atan2(-rod[2], rod[0]), lean: this.upright, held: null, tug: null,
        age: PLANT_TIME,
      });
      this.topple(d, 0.5, 0.8);
      move();
    }

    /** Leva o mastro para outro lugar. Os pontos soltos ficam onde estavam no mundo e o pano é puxado pelos presos. */
    carry(pos, q) {
      const { p, q: last } = this.cloth, d = V.sub(pos, this.pos);
      if (d[0] || d[1] || d[2]) for (let o = 0; o < p.length; o++) {
        const a = d[o % 3];
        p[o] -= a;
        last[o] -= a;
      }
      this.pos = pos;
      this.q = q;
    }

    /**
     * Um passo do mastro rumo ao apoio.
     * @param {number} dt @param {number} share fração do que falta neste quadro: quem leva a bandeira anda uma vez por
     * quadro, e o mastro divide esse passo em muitos para o pano não levar um tranco
     */
    follow(dt, share) {
      const to = this.goal(), g = this.glide, short = this.held || this.fall && this.tail > 0;
      this.tail = M.toward(this.tail, short ? POLE.carried : -POLE.buried, 2.5 * dt);
      if (!this.held && !g) {
        if (this.pos !== to.pos) this.carry(to.pos, to.q); else this.q = to.q;
        return;
      }
      const at = this.base = share < 1 && !this.flight
        ? { pos: V.lerp(this.base.pos, to.pos, share), q: Q.slerp(this.base.q, to.q, share) }
        : to;
      if (!g) {
        this.carry(at.pos, at.q);
        return;
      }
      g.k = Math.max(0, g.k - dt / g.time);
      const k = smooth(0, 1, g.k), pos = V.lerp(at.pos, g.pos, k);
      this.carry(g.side ? V.mad(pos, g.side, Math.sin(Math.PI * k)) : pos, Q.slerp(at.q, g.q, k));
      if (!g.k) this.glide = null;
    }

    /** O tempo do gesto e do tombo. @param {(x: number, z: number) => number} [ground] altura do chão; sem ela, é plano */
    clock(dt, gravity, ground) {
      const f = this.fall;
      if (f && ground && !f.laid) this.lay(ground);
      this.age += dt;
      if (this.tug) {
        this.tug.t = Math.min(1, this.tug.t + dt / this.tug.time);
        if (this.tug.t <= 0) this.tug = null;
      } else if (this.done) this.open = true;
      if (this.flight) this.soar(dt);
      // haste tombando em volta do pé: 3g/2L
      if (f && f.angle < f.flat) {
        f.rate += 1.5 * gravity / POLE.top * Math.sin(f.angle) * dt;
        f.angle = Math.min(f.flat, f.angle + f.rate * dt);
      }
    }

    /** Longe demais para se ver o pano mexer: ele vai duro, junto com o mastro. */
    drag(dt, gravity, ground) {
      this.clock(dt, gravity, ground);
      const { pos, q } = this.goal(), { cloth } = this, turn = Q.mul(q, Q.conj(this.q));
      for (let k = 0; k < cloth.n; k++) cloth.set(k, Q.rotate(turn, cloth.at(k)));
      this.pos = pos;
      this.q = q;
      this.glide = null;
      this.tail = this.held || this.fall && this.tail > 0 ? POLE.carried : -POLE.buried;
      cloth.shade();
      this.version++;
    }

    /**
     * Longe demais para se ver balançar, a que foi fincada a prumo já fica como ficaria daqui a um minuto: aberta e quieta.
     * @returns {boolean} se deu: a que cravou torta, a caída e a que está no jato de um motor continuam na conta
     */
    calm() {
      if (!this.standing || this.lean !== this.upright || this.blown) return false;
      this.dress(true);
      this.asleep = true;
      this.version++;
      return true;
    }

    /**
     * Derruba: o jato do motor faz com ela o que fez com a da Apollo 11.
     * @param {number[]} away direção do tombo @param {boolean} [loose] vale também para a que ainda não está firme
     */
    knock(away, loose = false) {
      if (this.fall || this.held || this.flight || !this.done && !loose) return false;
      this.age = Math.max(this.age, PLANT_TIME);
      const flat = [away[0], 0, away[2]];
      this.topple(V.len(flat) > 0.05 ? V.norm(flat) : Q.rotate(Q.y(this.yaw), [0, 0, 1]), 0.02, 0.35);
      this.asleep = false;
      return true;
    }

    /**
     * Avança o gesto, o tombo e o pano. Bandeira parada dorme e não custa nada.
     * @param {number} dt
     * @param {number} gravity
     * @param {(x: number, z: number) => number} [ground] altura do chão, para as que caem; sem ela, é plano
     */
    update(dt, gravity, ground) {
      const { blown } = this;
      if (blown) {
        this.asleep = false;
        this.still = 0;
      }
      if (this.asleep) {
        this.age += dt;
        return;
      }
      this.left = Math.min(this.left + dt, 0.05);
      const steps = Math.floor(this.left / STEP + 1e-6), relief = this.fall && ground ? this.relief(ground) : null;
      this.left -= steps * STEP;
      for (let left = steps; left > 0; left--) {
        this.clock(STEP, gravity, ground);
        this.follow(STEP, 1 / left);
        this.pinAll();
        this.cloth.step(
          STEP, gravity, FADE + (this.still > 25 ? 1.5 : 0), blown ? this.wind : null,
          this.ground - this.pos[1] + ABOVE, this.done ? ITERATIONS : ITERATIONS * 2, relief
        );
        const moving = this.held || this.flight || this.tug || this.fall && this.fall.angle < this.fall.flat;
        if (this.done && !moving) this.still += STEP;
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
    tube(flag.onPole(flag.tail), flag.poleTop(), POLE.radius);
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
