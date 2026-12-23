// PROTOTYPE - NOT FOR PRODUCTION
// Caramelo, o robô: um vira-lata de quatro patas de alumínio. Cada pata tem um apoio fixo no relevo
// (foot.js) e a cinemática inversa acha o ângulo do ombro e do joelho; o corpo é uma massa sobre uma mola
// que segue os quatro apoios e inclina com a ladeira. Andando ele alterna três patas no chão, trotando vai
// em diagonal e, correndo, voa: nesta gravidade todo galope vira uma fila de saltos.
//
// Origem no chão, embaixo do meio do corpo, frente em -Z. Repouso com as pernas esticadas para baixo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, DEG, clamp, sat, lerp, smooth, damp } = M;

  // ---- medidas (m) ---------------------------------------------------------------------------------------
  const L = 0.36;
  const HIP_Y = 2 * L;
  const STAND = 0.6;
  const HALF = { x: 0.17, z: 0.3 };
  const FOOT = 0.034;
  const LEGS = [['FL', -1, -1], ['FR', 1, -1], ['RL', -1, 1], ['RR', 1, 1]].map(([name, sx, sz]) => ({
    name,
    sx,
    sz,
    hip: [HALF.x * sx, HIP_Y, HALF.z * sz],
  }));
  const NECK = [0, HIP_Y + 0.05, -0.41];
  const HEAD = [0, HIP_Y + 0.19, -0.5];
  const TAIL = [0, HIP_Y + 0.07, 0.42];
  const ARM = { base: [0, HIP_Y + 0.15, -0.27], upper: 0.44, lower: 0.46 }, RACK = 6;

  const BONES = [
    { name: 'body', at: [0, HIP_Y, 0] },
    { name: 'neck', parent: 'body', at: NECK },
    { name: 'head', parent: 'neck', at: HEAD },
    { name: 'eyes', parent: 'head', at: HEAD },
    { name: 'tail', parent: 'body', at: TAIL },
    { name: 'tip', parent: 'tail', at: V.add(TAIL, [0, 0.14, 0.13]) },
    ...LEGS.flatMap(l => [
      { name: 'up' + l.name, parent: 'body', at: l.hip },
      { name: 'low' + l.name, parent: 'up' + l.name, at: V.add(l.hip, [0.035 * l.sx, -L, 0]) },
    ]),
    { name: 'arm', parent: 'body', at: ARM.base },
    { name: 'fore', parent: 'arm', at: V.add(ARM.base, [0, -ARM.upper, 0]) },
    { name: 'claw', parent: 'fore', at: V.add(ARM.base, [0, -ARM.upper - ARM.lower, 0]) },
    ...Array.from({ length: RACK }, (_, i) => ({ name: 'flag' + i, parent: 'body', at: [0, HIP_Y + 0.15, 0.2] })),
  ];

  const PAINT = {
    shell: { color: '#a8713a', metal: 0.2, rough: 0.36 },
    belly: { color: '#c9b79a', metal: 0.1, rough: 0.5 },
    dark: { color: '#25262a', metal: 0.5, rough: 0.42 },
    grey: { color: '#77787c', metal: 0.8, rough: 0.35 },
    steel: { color: '#b9babd', metal: 1, rough: 0.24 },
    rubber: { color: '#1a1a1c', rough: 0.9 },
    face: { color: '#07090c', rough: 0.08 },
    eye: { color: '#7fe9ff', glow: 1 },
    lamp: { color: '#fff4d8', glow: 1 },
    led: { color: '#ffab2e', glow: 0.8 },
    gold: { color: '#d58d2d', metal: 0.95, rough: 0.3, foil: 0.5 },
    white: { color: '#c9c6bc', rough: 0.6 },
    green: { color: '#128a47', rough: 0.7 },
    yellow: { color: '#f2c200', rough: 0.7 },
  };
  LUA.atlas.add('caramelo', 192, 40, (c, w, h) => {
    c.fillStyle = '#1b1310';
    c.font = `bold ${h * 0.86}px "Arial Narrow", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.letterSpacing = '3px';
    c.fillText('CARAMELO', w / 2 + 1, h * 0.55);
  });

  // ---- malha -----------------------------------------------------------------------------------------------
  // anel em pé, de frente para -Z
  const ring = (x, y, z, rx, ry) => LUA.MeshBuilder.ring(0, 0, 0, rx, ry, { n: 3.2, seg: 28 }).map(([a, , b]) => [
    x + a, y - b, z,
  ]);

  function body(b) {
    b.bone('body');
    const y = HIP_Y + 0.015;
    b.paint(PAINT.shell).loft(
      [
        [-0.43, 0.07, 0.055, 0.012], [-0.415, 0.1, 0.085, 0.01], [-0.37, 0.127, 0.108, 0.006],
        [-0.2, 0.135, 0.114, 0], [0.12, 0.128, 0.104, 0.004], [0.36, 0.125, 0.1, 0.006], [0.41, 0.1, 0.078, 0.008],
        [0.425, 0.07, 0.052, 0.01],
      ].map(([z, rx, ry, dy]) => ring(0, y + dy, z, rx, ry)),
      { capStart: true, capEnd: true }
    );
    b.paint(PAINT.belly).push().move(0, y - 0.085, -0.02).box(0.2, 0.09, 0.66, 0.03, 2).pop();
    // eixos dos ombros
    b.paint(PAINT.dark);
    for (const z of [-0.305, 0.3]) {
      b.push()
        .move(0, y - 0.01, z)
        .turnZ(Math.PI / 2)
        .move(0, -0.155, 0)
        .cylinder(0.088, 0.088, 0.31, { seg: 24, bevel: 0.012 })
        .pop();
    }
    for (const s of [-1, 1]) {
      b.paint(PAINT.shell)
        .push()
        .move(0.1365 * s, y + 0.03, -0.01)
        .turnY(s * Math.PI / 2)
        .decal('caramelo')
        .plate(0.27, 0.056)
        .pop()
        .push()
        .move(0.1345 * s, y - 0.035, 0.12)
        .turnY(s * Math.PI / 2)
        .decal('brasil')
        .plate(0.1, 0.07)
        .pop()
        .decal();
      b.paint(PAINT.grey)
        .push()
        .move(0.13 * s, y - 0.05, -0.1)
        .box(0.02, 0.03, 0.2, 0.006, 1)
        .pop()
        .paint(PAINT.led)
        .push()
        .move(0.141 * s, y - 0.05, -0.17)
        .box(0.004, 0.012, 0.03)
        .pop();
    }
    // caixa de instrumentos com manta
    b.paint(PAINT.gold).push().move(0, y + 0.115, -0.09).box(0.17, 0.045, 0.2, 0.012, 1).pop();
    // suporte das bandeiras: dois berços e seis tubos com o pano enrolado
    b.paint(PAINT.dark);
    for (const z of [0.07, 0.36]) b.push().move(0, y + 0.125, z).box(0.235, 0.05, 0.026, 0.008, 1).pop();
    for (let i = 0; i < RACK; i++) {
      const x = (i % 3 - 1) * 0.07, up = y + 0.165 + (i > 2 ? 0.05 : 0);
      b.bone('flag' + i)
        .push()
        .move(x, up, -0.12)
        .turnX(Math.PI / 2)
        .paint(PAINT.steel)
        .cylinder(0.0085, 0.0085, 0.72, { seg: 8, bevel: 0.002 })
        .push()
        .move(0, 0.2, 0)
        .paint([PAINT.green, PAINT.yellow, PAINT.white][i % 3])
        .cylinder(0.022, 0.02, 0.42, { seg: 12, bevel: 0.006 })
        .pop()
        .pop();
    }
    b.bone('body')
      .paint(PAINT.dark)
      .push()
      .move(0, HIP_Y + 0.13, -0.27)
      .cylinder(0.055, 0.05, 0.03, { seg: 20, bevel: 0.006 })
      .pop();
  }

  function head(b) {
    b.bone('neck')
      .paint(PAINT.dark)
      .tube([NECK, V.lerp(NECK, HEAD, 0.55), HEAD], 0.036, { seg: 14 })
      .push()
      .move(...NECK)
      .sphere(0.055, { seg: 18, rings: 12 })
      .pop();
    b.bone('head').push().move(...HEAD);
    b.paint(PAINT.shell).loft(
      [
        [0.075, 0.05, 0.045, 0.012], [0.055, 0.078, 0.066, 0.012], [0.0, 0.088, 0.078, 0.01],
        [-0.07, 0.085, 0.072, 0.004], [-0.105, 0.07, 0.056, 0],
      ].map(
        ([z, rx, ry, dy]) => ring(0, dy, z, rx, ry)
      ).reverse(),
      { capStart: true, capEnd: true }
    );
    b.paint(PAINT.face).push().move(0, 0.008, -0.103).box(0.128, 0.086, 0.02, 0.02, 3).pop(); // rosto de vidro
    // focinho
    b.paint(PAINT.belly)
      .push()
      .move(0, -0.045, -0.12)
      .box(0.075, 0.045, 0.085, 0.018, 2)
      .pop()
      .paint(PAINT.rubber)
      .push()
      .move(0, -0.03, -0.162)
      .sphere(0.016, { seg: 12, rings: 8 })
      .pop();
    for (const s of [-1, 1]) {
      // orelha dobrada, de vira-lata
      b.paint(PAINT.dark)
        .push()
        .move(0.082 * s, 0.05, 0.005)
        .turnZ(-0.5 * s)
        .turnX(0.25)
        .box(0.018, 0.115, 0.06, 0.009, 2)
        .pop()
        .paint(PAINT.shell)
        .push()
        .move(0.118 * s, 0.098, -0.01)
        .turnZ(-1.9 * s)
        .turnX(0.1)
        .box(0.016, 0.085, 0.055, 0.008, 2)
        .pop();
      b.paint(PAINT.dark)
        .push()
        .move(0.05 * s, 0.088, -0.05)
        .turnX(-Math.PI / 2)
        .cylinder(0.015, 0.018, 0.035, { seg: 12 })
        .paint(PAINT.lamp)
        .push()
        .move(0, 0.0345, 0)
        .cylinder(0.0145, 0.0145, 0.003, { seg: 12 })
        .pop()
        .pop();
    }
    b.bone('eyes').paint(PAINT.eye);
    for (const s of [-1, 1]) {
      b.push().move(0.03 * s, 0.014, -0.1125).scale(1, 1.35, 0.35).sphere(0.0145, { seg: 14, rings: 10 }).pop();
    }
    // coleira
    b.pop()
      .bone('head')
      .paint(PAINT.led)
      .push()
      .move(HEAD[0], HEAD[1] - 0.075, HEAD[2] + 0.03)
      .box(0.05, 0.02, 0.05, 0.008, 1)
      .pop();
  }

  function tail(b) {
    const mid = V.add(TAIL, [0, 0.14, 0.13]), end = V.add(mid, [0, 0.2, -0.03]);
    b.bend('tail', 'tip', mid, [0, 1, 0.4], 0.07)
      .paint(PAINT.dark)
      .tube([TAIL, V.add(TAIL, [0, 0.05, 0.075]), mid, V.add(mid, [0, 0.11, 0.02]), end], t => 0.013 - 0.008 * t, {
        seg: 10,
      })
      .bone('tip')
      .paint(PAINT.led)
      .push()
      .move(...end)
      .sphere(0.013, { seg: 10, rings: 8 })
      .pop();
  }

  function legs(b) {
    for (const l of LEGS) {
      const [x, y, z] = l.hip;
      const s = l.sx;
      const kx = x + 0.035 * s;
      const up = 'up' + l.name;
      const low = 'low' + l.name;
      b.bone(up)
        .paint(PAINT.dark)
        .push()
        .move(x + 0.012 * s, y, z)
        .turnZ(-s * Math.PI / 2)
        .cylinder(0.068, 0.062, 0.062, { seg: 22, bevel: 0.01 })
        .paint(PAINT.steel)
        .push()
        .move(0, 0.06, 0)
        .cylinder(0.024, 0.02, 0.008, { seg: 14 })
        .pop()
        .pop();
      b.paint(PAINT.shell).loft(
        [
          [0.045, 0.026, 0.052], [0, 0.03, 0.058], [-0.14, 0.024, 0.042], [-0.28, 0.02, 0.032], [-0.35, 0.02, 0.03],
        ].map(
          ([dy, rx, rz], i) => LUA.MeshBuilder.ring(kx + 0.002 * s, y + dy, z, rx, rz, { n: 2.8, seg: 20 })
        ),
        { capStart: true, capEnd: true }
      );
      b.paint(PAINT.dark)
        .push()
        .move(kx - 0.024, y - L, z)
        .turnZ(-Math.PI / 2)
        .cylinder(0.036, 0.036, 0.048, { seg: 18, bevel: 0.006 })
        .pop();
      const shin = [[-0.005, 0.015, 0.027], [-0.1, 0.0135, 0.022], [-0.24, 0.011, 0.016], [-L + FOOT, 0.012, 0.014]];
      b.bone(low).paint(PAINT.grey).loft(
        shin.map(([dy, rx, rz]) => LUA.MeshBuilder.ring(kx, y - L + dy, z, rx, rz, { n: 2.4, seg: 16 })),
        { capStart: true, capEnd: true }
      );
      b.paint(PAINT.rubber)
        .push()
        .move(kx, y - 2 * L + FOOT, z)
        .scale(1, 1, 1.15)
        .sphere(FOOT, { seg: 16, rings: 10 })
        .pop();
    }
  }

  function arm(b) {
    const [x, y, z] = ARM.base, knee = y - ARM.upper, end = knee - ARM.lower;
    b.bone('arm')
      .paint(PAINT.dark)
      .push()
      .move(x - 0.03, y, z)
      .turnZ(-Math.PI / 2)
      .cylinder(0.038, 0.038, 0.06, { seg: 18, bevel: 0.006 })
      .pop()
      .paint(PAINT.shell)
      .tube([[x, y, z], [x, y - 0.06, z], [x, knee, z]], 0.021, { seg: 14 });
    b.bone('fore')
      .paint(PAINT.dark)
      .push()
      .move(x - 0.028, knee, z)
      .turnZ(-Math.PI / 2)
      .cylinder(0.031, 0.031, 0.056, { seg: 18, bevel: 0.005 })
      .pop()
      .paint(PAINT.grey)
      .tube([[x, knee, z], [x, end + 0.02, z]], 0.0165, { seg: 12 });
    b.bone('claw')
      .paint(PAINT.dark)
      .push()
      .move(x, end + 0.02, z)
      .sphere(0.026, { seg: 14, rings: 10 })
      .pop()
      .paint(PAINT.steel);
    for (const s of [-1, 1]) {
      b.tube(
        [
          [x + 0.012 * s, end, z], [x + 0.034 * s, end - 0.025, z], [x + 0.03 * s, end - 0.055, z],
          [x + 0.014 * s, end - 0.075, z],
        ],
        0.0075,
        { seg: 8 }
      );
    }
  }

  // ---- andadura ------------------------------------------------------------------------------------------------
  const GAITS = {
    walk: { offset: [0.25, 0.75, 0, 0.5], duty: 0.74, height: 0.09 },
    trot: { offset: [0, 0.5, 0.5, 0], duty: 0.56, height: 0.11 },
  };

  class RobotBody {
    static get BONES() { return BONES; }
    static get STAND() { return STAND; }
    static get RACK() { return RACK; }

    static build() {
      const b = new LUA.MeshBuilder(BONES);
      for (const part of [body, head, tail, legs, arm]) part(b);
      return b.build();
    }

    /** @param {(x: number, z: number) => number} groundAt altura do chão */
    constructor(groundAt) {
      this.groundAt = groundAt;
      this.rig = new LUA.Rig(BONES);
      this.feet = LEGS.map(() => new LUA.Foot(groundAt));
      this.fresh = true;
      this.clock = 0;
      this.idle = 0;
      this.s = {
        height: STAND,
        sink: 0,
        bounce: 0,
        pitch: 0,
        roll: 0,
        lean: 0,
        wag: 0,
        sit: 0,
        arm: 0,
        look: [0, 0],
        shake: 0,
      };
      this.last = [0, 0, 0];
      this.acc = [0, 0, 0];
      this.takeoff = null;
      this.view = { pos: [0, 1, 0], fwd: [0, 0, -1], up: [0, 1, 0] };
    }

    reset() {
      this.fresh = true;
      return this;
    }

    /**
     * Avança a animação.
     * @param {number} dt
     * @param {object} s estado do Walker (pos, yaw, yawRate, vel, grounded, crouch, impact, gait) e mais: look
     *   {yaw, pitch} · fold: 1 = encolhido na garagem · mood: 'happy' abana o rabo, 'shake' sacode a poeira, 'rest'
     *   senta · flags: quantas leva nas costas · action: {type: 'plant', t, grips}
     * @returns {Array<{side: number, pos: number[], yaw: number, strength: number}>} patas que tocaram o chão agora
     */
    update(dt, s) {
      const w = this.s;
      const steps = [];
      const turn = Q.y(s.yaw);
      const ahead = Q.rotate(turn, [0, 0, -1]);
      const right = Q.rotate(turn, [1, 0, 0]);
      const speed = Math.hypot(s.vel[0], s.vel[2]);
      const b = { ...s, turn, ahead, right, speed, fold: s.fold || 0 };
      this.clock += dt;
      if (this.fresh) {
        this.feet.forEach((f, i) => {
          const n = this.neutral(b, i);
          f.place(n[0], n[1], s.yaw);
        });
        this.last = s.vel;
        this.takeoff = null;
        this.fresh = false;
      }
      if (dt > 0) this.acc = V.damp(this.acc, V.mul(V.sub(s.vel, this.last), 1 / Math.max(dt, 1 / 240)), 8, dt);
      this.last = s.vel;
      this.idle = speed < 0.1 && s.grounded && !s.action ? this.idle + dt : 0;
      if (!s.grounded) this.fly(b); else this.walk(dt, b, steps);
      this.chassis(dt, b);
      this.solveLegs(b);
      this.gestures(dt, b);
      this.reach(dt, b);
      this.rig.solve(LUA.mat4.trs(s.pos, turn));
      const r = this.rig;
      this.view = {
        pos: r.point('head', V.add(HEAD, [0, 0.03, -0.14])),
        fwd: V.norm(r.dir('head', [0, 0, -1])),
        up: V.norm(r.dir('head', [0, 1, 0])),
      };
      return steps;
    }

    /** Câmera do focinho e lanternas. */
    head() { return this.view; }

    /** Apoio neutro da pata i, adiantado de `lead` segundos de movimento; em curva, segue o giro do corpo. */
    neutral(b, i, lead = 0) {
      const l = LEGS[i];
      const x = l.hip[0] + 0.045 * l.sx;
      const z = l.hip[2] + 0.01;
      const spin = clamp(b.yawRate || 0, -4, 4) * lead;
      const c = Math.cos(spin);
      const n = Math.sin(spin);
      const lx = x * c + z * n;
      const lz = -x * n + z * c;
      return [
        b.pos[0] + b.right[0] * lx - b.ahead[0] * lz + b.vel[0] * lead,
        b.pos[2] + b.right[2] * lx - b.ahead[2] * lz + b.vel[2] * lead,
      ];
    }

    walk(dt, b, steps) {
      if (this.takeoff) {
        this.takeoff = null;
        const strength = sat(0.35 + b.impact / 3);
        this.feet.forEach((f, i) => {
          f.land();
          steps.push({ side: i, pos: f.at, yaw: f.yaw, strength });
        });
      }
      const moving = b.gait.mode === 'walk';
      const g = b.speed > 0.95 ? GAITS.trot : GAITS.walk;
      const pace = b.speed + Math.abs(b.yawRate) * 0.25;
      const cycle = moving ? clamp(LUA.robotSpec().stride / Math.max(pace, 0.3), 0.32, 1.4) : 0.6;
      this.feet.forEach((f, i) => {
        const phase = (b.gait.phase + g.offset[i]) % 1;
        const pair = this.feet[i ^ 1];
        const home = this.neutral(b, i);
        const off = Math.hypot(home[0] - f.at[0], home[1] - f.at[2]);
        if (!f.up) {
          if (moving && phase > g.duty && phase < 0.93 && off > 0.03) {
            f.lift((1 - phase) * cycle, g.height);
          } else if (off > 0.3 && !pair.up) {
            f.lift(0.16, 0.08);
          } // perna no limite: pisa antes da hora
          // parado, arruma uma pata por vez
          else if (!moving && off > 0.06 && this.feet.every(q => !q.up) && f.held > 0.05) f.lift(0.2, 0.06);
        }
        const left = (1 - f.t) * f.time;
        const target = this.neutral(b, i, left + (moving ? g.duty * cycle * 0.5 : 0));
        if (f.update(dt, target, b.yaw)) {
          steps.push({ side: i, pos: f.at, yaw: f.yaw, strength: clamp(0.18 + b.speed * 0.09, 0.15, 0.5) });
        }
      });
    }

    /** Salto: as patas de trás empurram por último e as da frente chegam primeiro. */
    fly(b) {
      const back = Q.conj(b.turn), p = b.gait.phase;
      if (!this.takeoff) this.takeoff = this.feet.map(f => Q.rotate(back, V.sub(f.at, b.pos)));
      const v = Q.rotate(back, b.vel), stance = LUA.robotSpec().stance;
      this.feet.forEach((f, i) => {
        const l = LEGS[i];
        const land = [
          l.hip[0] + 0.045 * l.sx + v[0] * stance * 0.5, 0,
          l.hip[2] + clamp(v[2] * stance * 0.6, -0.2, 0.2) + (b.speed > 1 ? -0.05 : 0),
        ];
        const k = smooth(l.sz < 0 ? 0.05 : 0.2, l.sz < 0 ? 0.8 : 0.95, p);
        const rel = V.lerp(this.takeoff[i], land, k);
        rel[1] = Math.max(rel[1], 0) + 0.2 * Math.sin(Math.PI * Math.min(1, p * 1.06));
        const at = V.add(b.pos, Q.rotate(b.turn, rel));
        at[1] = Math.max(at[1], this.groundAt(at[0], at[2]));
        f.carry(at, b.yaw);
      });
    }

    /** Corpo sobre mola: altura média dos apoios, inclinação da ladeira, balanço da passada e da aceleração. */
    chassis(dt, b) {
      const w = this.s;
      const h = Math.min(dt, 1 / 30);
      const rest = b.mood === 'rest' && this.idle > 1 ? 1 : 0;
      const ground = this.feet.map(f => this.groundAt(f.at[0], f.at[2]));
      const mean = (ground[0] + ground[1] + ground[2] + ground[3]) / 4 - b.pos[1];
      w.sit = damp(w.sit, rest, 3, dt);
      if (b.impact > 0.3) w.bounce -= Math.min(b.impact, 3) * 0.9;
      w.bounce += (-170 * w.sink - 17 * w.bounce) * h;
      w.sink = clamp(w.sink + w.bounce * h, -0.2, 0.08);
      const air = b.grounded ? 0 : 1;
      const bob = b.gait.mode === 'walk' ? Math.sin(b.gait.phase * TAU * 2) * 0.008 * sat(b.speed) : 0;
      const stand = lerp(STAND, 0.27, b.fold) - 0.17 * b.crouch * (1 - air * 0.6) - 0.1 * w.sit;
      w.height = damp(w.height, stand + (air ? 0.02 : clamp(mean, -0.25, 0.25)), 14, dt);
      const pitch = Math.atan2((ground[0] + ground[1] - ground[2] - ground[3]) / 2, HALF.z * 2);
      const roll = Math.atan2((ground[1] + ground[3] - ground[0] - ground[2]) / 2, HALF.x * 2 + 0.09);
      const leap = b.gait.mode === 'lope'
        ? (air
          ? lerp(0.16, -0.13, b.gait.phase)
          : lerp(-0.08, 0.12, sat((this.stanceT = (this.stanceT || 0) + dt) / 0.16)))
        : 0;
      if (air) this.stanceT = 0;
      w.pitch = damp(
        w.pitch,
        (air ? 0 : clamp(pitch, -0.6, 0.6)) + leap + clamp(V.dot(this.acc, b.ahead) * 0.014, -0.12, 0.12)
        + 0.34 * w.sit,
        10, dt
      );
      w.roll = damp(
        w.roll, (air ? 0 : clamp(roll, -0.5, 0.5)) + clamp((b.yawRate || 0) * b.speed * 0.012, -0.14, 0.14), 10, dt
      );
      w.shake = damp(w.shake, b.mood === 'shake' ? 1 : 0, 9, dt);
      const shake = w.shake * Math.sin(this.clock * 42) * 0.2;
      const breath = Math.sin(this.clock * 2.1) * 0.003;
      this.bodyQ = Q.mul(b.turn, Q.euler(shake * 0.25, w.pitch, w.roll + shake));
      this.bodyP = V.add(
        b.pos, V.add([0, w.height + w.sink + bob + breath, 0], Q.rotate(b.turn, [0, 0, 0.05 * w.sit]))
      );
      const c = Q.conj(b.turn);
      this.rig.move('body', V.sub(Q.rotate(c, V.sub(this.bodyP, b.pos)), [0, HIP_Y, 0])).rot(
        'body', Q.mul(c, this.bodyQ)
      );
    }

    solveLegs(b) {
      const front = Q.rotate(this.bodyQ, [0, 0, -1]), across = Q.rotate(this.bodyQ, [1, 0, 0]);
      LEGS.forEach((l, i) => {
        const f = this.feet[i];
        const hip = V.add(this.bodyP, Q.rotate(this.bodyQ, V.sub(l.hip, [0, HIP_Y, 0])));
        const side = Q.rotate(this.bodyQ, [0.035 * l.sx, 0, 0]);
        const top = V.add(hip, side);
        const tip = V.add(f.at, [0, FOOT, 0]);
        // os dois joelhos dobram para trás, como nos robôs de carga: sobra espaço na frente para subir pedra
        const { mid, end } = LUA.ik2(top, tip, V.mul(front, -1), L, L - FOOT);
        const up = Q.aimHinge(V.sub(mid, top), across);
        const low = Q.aimHinge(V.sub(end, mid), across);
        this.rig.rot('up' + l.name, Q.mul(Q.conj(this.bodyQ), up)).rot('low' + l.name, Q.mul(Q.conj(up), low));
        f.miss = V.dist(end, tip);
      });
    }

    gestures(dt, b) {
      const w = this.s;
      const r = this.rig;
      const look = b.look || { yaw: 0, pitch: 0 };
      const t = this.clock;
      const happy = b.mood === 'happy' ? 1 : 0.25 + 0.3 * sat(b.speed / 3);
      const sniff = this.idle > 5 && b.mood !== 'rest' ? smooth(0, 1, Math.sin((this.idle - 5) * 0.55)) : 0;
      w.look[0] = damp(
        w.look[0], clamp(look.yaw + (this.idle > 2 ? 0.4 * Math.sin(t * 0.43) * Math.sin(t * 0.171) : 0), -1.2, 1.2),
        7, dt
      );
      w.look[1] = damp(w.look[1], clamp(look.pitch - w.pitch * 0.8 - sniff * 0.55, -0.9, 0.7), 7, dt);
      w.wag = damp(w.wag, happy, 4, dt);
      const curious = 0.12 * Math.sin(t * 0.31) * sat(this.idle), bow = b.fold * 1.0;
      r.rot('neck', Q.euler(w.look[0] * 0.4, w.look[1] * 0.45 - sniff * 0.5 - bow * 1.1))
        .rot('head', Q.euler(w.look[0] * 0.6, w.look[1] * 0.55 + bow * 0.9, curious))
        .size('eyes', (t * 0.27) % 1 > 0.965 ? 0.05 : 1);
      r.rot('tail', Q.euler(w.wag * 0.55 * Math.sin(t * (6 + 8 * happy)), -0.15 * w.wag - b.fold * 1.2)).rot(
        'tip', Q.euler(w.wag * 0.4 * Math.sin(t * (6 + 8 * happy) - 0.9), -b.fold * 0.6)
      );
      const left = b.flags === undefined ? RACK : b.flags;
      for (let i = 0; i < RACK; i++) r.size('flag' + i, i < left ? 1 : 0);
    }

    /** Braço: dobrado nas costas; ao fincar, a garra segue o mastro. */
    reach(dt, b) {
      const w = this.s;
      const a = b.action;
      const grip = a && a.type === 'plant' ? smooth(0, 0.12, a.t) * (1 - smooth(0.86, 1, a.t)) : 0;
      w.arm = damp(w.arm, grip, a ? 16 : 6, dt);
      const root = V.add(this.bodyP, Q.rotate(this.bodyQ, V.sub(ARM.base, [0, HIP_Y, 0])));
      const front = Q.rotate(this.bodyQ, [0, 0, -1]);
      const up = Q.rotate(this.bodyQ, [0, 1, 0]);
      // deitado para a frente e dobrado sobre si, sem esbarrar nas bandeiras
      const idleUp = Q.mul(this.bodyQ, Q.x(-100 * DEG)), idleLow = Q.mul(idleUp, Q.x(176 * DEG));
      let qa = idleUp, qb = idleLow;
      if (a) this.held = a.grips[0];
      if (w.arm > 0.001 && this.held) {
        const { mid, end } = LUA.ik2(root, V.mad(this.held, front, -0.05), up, ARM.upper, ARM.lower + 0.03);
        const across = Q.rotate(this.bodyQ, [1, 0, 0]);
        qa = Q.slerp(idleUp, Q.aimHinge(V.sub(mid, root), across), w.arm);
        qb = Q.slerp(idleLow, Q.aimHinge(V.sub(end, mid), across), w.arm);
      }
      this.rig.rot('arm', Q.mul(Q.conj(this.bodyQ), qa)).rot('fore', Q.mul(Q.conj(qa), qb));
    }

    /** Ponta da garra no mundo. */
    claw() { return this.rig.point('claw', V.add(ARM.base, [0, -ARM.upper - ARM.lower - 0.05, 0])); }
  }

  LUA.RobotBody = RobotBody;

  /** Números do Walker para o robô, lidos dos ajustes. */
  LUA.robotSpec = () => {
    const T = LUA.tune;
    return {
      mass: T.robot_mass,
      walk: T.robot_walk,
      run: T.robot_run,
      hop: T.robot_hop,
      stance: T.robot_stance,
      grip: T.robot_grip,
      airGrip: T.robot_air,
      jumpMin: T.robot_jump * 0.6,
      jumpMax: T.robot_jump,
      charge: 0.35,
      turn: 7,
      spin: 4.5,
      twist: 24,
      radius: 0.42,
      height: 0.85,
      stride: 0.78,
    };
  };

  // ---- vitrine: ?model=robot&anim=idle|walk|trot|run|jump|plant|fold|happy&t=segundos --------------------------
  LUA.showcase = LUA.showcase || {};
  LUA.showcase.robot = stage => {
    const built = RobotBody.build(), mesh = LUA.gl.model(stage.gl, built);
    console.log(`robô: ${built.triangles} triângulos, ${built.count} vértices, ${BONES.length} ossos`);
    const object = { mesh, rig: null, dust: 0.4, dustTop: 0.45, glow: 5 };
    return {
      objects: [object],
      update(t, p) {
        const face = (p.face || 0) * DEG;
        const spec = LUA.robotSpec();
        const walker = new LUA.Walker({ terrain: stage.terrain, spec }).place(p.x0 || 0, p.z0 || 0, face);
        const robot = new RobotBody((x, z) => stage.terrain.height(x, z));
        const anim = p.anim || 'idle';
        const dir = Q.rotate(Q.y(face), [0, 0, -1]);
        const k = { walk: 0.45, trot: 1, run: 1 }[anim] || 0;
        const T = Math.max(t, 1 / 60);
        for (let now = 0; now < T - 1e-6; now += 1 / 60) {
          walker.update(
            1 / 60,
            { move: [dir[0] * k, dir[2] * k], run: anim === 'run', jump: anim === 'jump' && now < 0.4 },
            LUA.tune.gravity
          );
          const pole = V.mad(walker.pos, dir, 0.92);
          const action = anim === 'plant'
            ? {
              type: 'plant',
              t: sat(now / 2.2),
              grips: [V.add(pole, [0, 1.0 + 0.35 * Math.max(0, 1 - now / 1.2), 0])],
            }
            : null;
          robot.update(1 / 60, {
            ...walker,
            yawRate: walker.yawRate,
            action,
            fold: anim === 'fold' ? 1 : 0,
            mood: anim,
            flags: anim === 'plant' ? 5 : 6,
          });
        }
        object.rig = robot.rig;
        p.x = walker.pos[0];
        p.z = walker.pos[2];
        if (p.follow) p.y = walker.pos[1] - stage.terrain.height(p.x, p.z) + 0.6;
      },
    };
  };
})();
