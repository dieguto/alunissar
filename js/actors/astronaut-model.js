// PROTOTYPE - NOT FOR PRODUCTION
// O astronauta: malha do traje e animação procedural sobre a física de walker.js. Nada é gravado: os pés
// ficam presos ao relevo e a cinemática inversa dobra os joelhos; o quadril desce o que for preciso para as
// duas botas alcançarem o chão; os braços são molas, porque o traje pressurizado os deixa meio abertos e
// eles continuam subindo quando o corpo já começou a cair.
//
// Origem do modelo no chão, entre os pés, frente em -Z. Pose de repouso em pé, braços para baixo.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, DEG, clamp, sat, lerp, smooth, damp } = M;

  // ---- medidas do corpo (m) ----------------------------------------------------------------------------
  const SIDES = [-1, 1], NAME = ['L', 'R'];
  const HIPS = [0, 0.96, 0];
  const CHEST = [0, 1.07, 0.01];
  const NECK = [0, 1.52, 0];
  const EYE = [0, 1.7, -0.1];
  const LEG = { x: 0.118, hip: 0.92, knee: 0.505, ankle: 0.11, upper: 0.415, lower: 0.395, toe: 0.2 };
  const ARM = { x: 0.285, shoulder: 1.405, elbow: 1.125, wrist: 0.865, upper: 0.28, lower: 0.26, palm: 0.075 };
  const REACH = (LEG.upper + LEG.lower) * 0.992;

  const BONES = [
    { name: 'hips', at: HIPS },
    { name: 'chest', parent: 'hips', at: CHEST },
    { name: 'head', parent: 'chest', at: NECK },
    ...SIDES.flatMap((s, i) => [
      { name: 'arm' + NAME[i], parent: 'chest', at: [ARM.x * s, ARM.shoulder, 0] },
      { name: 'fore' + NAME[i], parent: 'arm' + NAME[i], at: [ARM.x * s, ARM.elbow, 0] },
      { name: 'hand' + NAME[i], parent: 'fore' + NAME[i], at: [ARM.x * s, ARM.wrist, 0] },
      { name: 'thigh' + NAME[i], parent: 'hips', at: [LEG.x * s, LEG.hip, 0] },
      { name: 'shin' + NAME[i], parent: 'thigh' + NAME[i], at: [LEG.x * s, LEG.knee, 0] },
      { name: 'foot' + NAME[i], parent: 'shin' + NAME[i], at: [LEG.x * s, LEG.ankle, 0] },
    ]),
  ];

  // ---- poses dos braços: ângulo para a frente, para fora e dobra do cotovelo (graus) -----------------------
  const ARMS = {
    idle: [10, 15, 30],
    walk: [12, 16, 34],
    lope: [24, 34, 46],
    rise: [48, 30, 38],
    crouch: [-34, 24, 26],
    use: [58, 6, 52],
    wave: [18, 128, 46],
    balance: [14, 84, 26],
    shove: [86, 4, 12],
    cheer: [158, -30, 14],
  };
  // bandeira de quem leva uma: presa ao lado da mochila, um pouco deitada, com a vareta para trás e para a direita
  // slip: m que o mastro escorre pelas alças no mortal, senão de cabeça para baixo a ponta tocaria o chão
  const MOUNT = { at: [0.2, 0.98, 0.43], turn: Q.mul(Q.x(8 * DEG), Q.y(-54 * DEG)), slip: 0.32 };
  // inclinação do tronco (graus): a mochila puxa para trás e o corpo compensa
  const LEAN = { idle: 3, walk: 8, lope: 9, crouch: 24 };
  // quanto da inclinação de equilíbrio (atan de aceleração sobre gravidade) o tronco mostra, e os limites (rad)
  const TILT = { share: 0.72, ahead: 0.5, back: -0.36, side: 0.36 };
  // empurrão: quanto o tronco se inclina (rad) e o quadril avança (m) com os braços esticados, e o punho dobrado para
  // trás · stoop: o que se inclina a mais para alcançar o robô
  const PRESS = { lean: 0.34, stoop: 0.45, hips: 0.16, wrist: 68 * DEG };
  // arremesso: rad que o tronco gira para armar o braço e, com a mão já vazia, para acompanhar; rad que ele vai para trás e
  // para a frente; m que o mastro passa por fora do ombro ao sair das costas ou chegar a elas
  const HURL = { wind: -0.55, follow: 0.45, back: -0.1, bow: 0.36, wide: 0.26 };
  const JOLT = { lean: 0.42, time: 0.35 }; // rad que o peito leva num tranco, e a fração do gesto em que ele volta
  const HEEL_IN = 0.42; // m que o pé pousa fora do prumo para cada g de aceleração
  const SPRING = { k: 58, c: 8.5 }; // molas dos braços

  // ---- malha -----------------------------------------------------------------------------------------------
  const PAINT = {
    suit: { color: '#bfbcb2', rough: 0.85, cloth: 0.9 },
    suitDark: { color: '#a9a69c', rough: 0.85, cloth: 0.8 },
    shell: { color: '#c6c3ba', rough: 0.4 },
    pack: { color: '#b7b4aa', rough: 0.7, cloth: 0.5, team: 5 },
    glove: { color: '#6d6e70', rough: 0.8, cloth: 0.5 },
    tip: { color: '#3d6f96', rough: 0.6 },
    sole: { color: '#5d646b', rough: 0.85 },
    ring: { color: '#b9babd', metal: 1, rough: 0.28 },
    red: { color: '#a8231c', metal: 0.5, rough: 0.35 },
    blue: { color: '#1f4f9c', metal: 0.5, rough: 0.35 },
    hose: { color: '#83858a', rough: 0.55, cloth: 0.2 },
    dark: { color: '#26272b', rough: 0.5 },
    visor: { color: '#e8a634', metal: 1, rough: 0.05 },
    green: { color: '#128a47', rough: 0.8, cloth: 0.6, team: 1 },
    yellow: { color: '#f2c200', rough: 0.8, cloth: 0.6, team: 2 },
    lamp: { color: '#fff4d8', glow: 1 },
    led: { color: '#63ff9c', glow: 0.7 },
  };

  LUA.atlas.add('rcu', 96, 64, (c, w, h) => { // caixa de controle do peito
    c.fillStyle = '#b9b6ac';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#15171b';
    c.fillRect(8, 8, 46, 22);
    c.fillStyle = '#7dffa6';
    c.font = 'bold 13px monospace';
    c.fillText('O2 98', 11, 24);
    c.fillStyle = '#2a2c31';
    for (const x of [66, 82]) {
      c.beginPath();
      c.arc(x, 18, 6, 0, TAU);
      c.fill();
    }
    c.fillStyle = '#a3211b';
    c.fillRect(10, 42, 16, 10);
    c.fillStyle = '#e8b21e';
    c.fillRect(34, 42, 16, 10);
    c.fillStyle = '#1f4f9c';
    c.fillRect(58, 42, 16, 10);
  });

  /** Manga ou perna: anéis em volta de um eixo vertical, com dobras de tecido e gomos opcionais nas juntas. */
  function sleeve(b, noise, {
    x, z = 0, from, to, r0, r1, fold = 0.05, bellows = null, seg = 20, squash = 1, step = 0.02, caps = false,
  }) {
    const n = Math.max(3, Math.round(Math.abs(from - to) / step)), rings = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = lerp(from, to, t);
      const r = lerp(r0, r1, t);
      const g = bellows
        ? 0.011 * Math.exp(-(((y - bellows) / 0.055) ** 2)) * Math.cos((y - bellows) * TAU / 0.036)
        : 0;
      rings.push(Array.from({ length: seg }, (_, k) => {
        const a = TAU * k / seg;
        const w = noise(a / TAU * 4, y * 15 + x * 9, 4) * 0.7 + noise(a / TAU * 8, y * 31 - x * 7, 8) * 0.4;
        const q = r * (1 + fold * w) + g;
        return [x + q * Math.cos(a), y, z + q * Math.sin(a) * squash];
      }));
    }
    return b.loft(rings, { capStart: caps, capEnd: caps });
  }

  function torso(b, noise) {
    const shape = [
      [0.83, 0.07, 0.07, 0], [0.86, 0.15, 0.112, 0], [0.905, 0.2, 0.138, 0.003], [0.97, 0.21, 0.16, 0.006],
      [1.04, 0.202, 0.163, 0.008], [1.14, 0.212, 0.172, 0.004], [1.25, 0.232, 0.184, 0], [1.35, 0.24, 0.182, 0],
      [1.42, 0.222, 0.168, 0], [1.47, 0.178, 0.15, 0], [1.505, 0.142, 0.14, 0],
    ];
    const at = y => {
      let i = 0;
      while (i < shape.length - 2 && y > shape[i + 1][0]) i++;
      const [a, c] = [shape[i], shape[i + 1]], t = smooth(a[0], c[0], y);
      return a.map((v, k) => lerp(v, c[k], t));
    };
    const rings = [];
    for (let y = 0.83; y < 1.506; y += 0.0168) {
      const [, rx, rz, z] = at(y);
      rings.push(LUA.MeshBuilder.ring(0, y, z, rx, rz, { n: 2.5, seg: 32 }).map(([px, , pz], k) => {
        const w = 1 + 0.045 * (noise(k / 32 * 6, y * 13, 6) + 0.5 * noise(k / 32 * 12, y * 27, 12));
        return [px * w, y, (pz - z) * w + z];
      }));
    }
    b.bend('hips', 'chest', CHEST, [0, 1, 0], 0.11).paint(PAINT.suit).loft(rings);
    // cinto
    b.bone('hips')
      .paint(PAINT.suitDark)
      .push()
      .move(0, 0.985, 0.008)
      .scale(1, 1, 0.83)
      .torus(0.2, 0.013, { seg: 32, sides: 8 })
      .pop();

    // mochila e reserva de oxigênio
    b.bone('chest')
      .paint(PAINT.pack)
      .push()
      .move(0, 1.235, 0.292)
      .box(0.47, 0.64, 0.225, 0.045, 3)
      .pop()
      .push()
      .move(0, 1.625, 0.285)
      .box(0.45, 0.13, 0.19, 0.03, 2)
      .pop();
    b.paint(PAINT.suitDark)
      .push()
      .move(0, 1.235, 0.292)
      .box(0.478, 0.016, 0.234, 0.006, 1)
      .pop()
      .push()
      .move(0, 1.42, 0.292)
      .box(0.478, 0.012, 0.234, 0.005, 1)
      .pop();
    b.push()
      .move(0, 1.31, 0.407)
      .paint(PAINT.pack)
      .decal('brasil')
      .plate(0.2, 0.14)
      .pop()
      .push()
      .move(0, 1.13, 0.407)
      .decal('nave-brasil')
      .plate(0.22, 0.069)
      .pop()
      .decal();
    b.paint(PAINT.dark)
      .push()
      .move(0.17, 0.975, 0.4)
      .box(0.07, 0.04, 0.02, 0.006, 1)
      .pop()
      .paint(PAINT.led)
      .push()
      .move(0.17, 1.47, 0.407)
      .box(0.03, 0.012, 0.006)
      .pop();
    b.paint(PAINT.ring).tube([[-0.19, 1.68, 0.3], [-0.19, 1.86, 0.31], [-0.195, 1.97, 0.315]], 0.004, { seg: 6 });
    for (const s of SIDES) {
      b.paint(PAINT.suitDark).tube(
        [
          [0.13 * s, 1.5, 0.2], [0.15 * s, 1.515, 0.1], [0.155 * s, 1.47, -0.07], [0.15 * s, 1.36, -0.17],
          [0.14 * s, 1.27, -0.188],
        ],
        0.016,
        { seg: 8 }
      );
    }

    b.push()
      .move(0, 1.175, -0.212)
      .turnX(0.1)
      .paint(PAINT.shell)
      .box(0.25, 0.165, 0.085, 0.014, 2)
      .push()
      .move(0, 0.005, -0.0435)
      .turnY(Math.PI)
      .decal('rcu')
      .plate(0.215, 0.135)
      .pop()
      .decal()
      .paint(PAINT.dark)
      .push()
      .move(0.075, 0.09, 0)
      .cylinder(0.011, 0.011, 0.018, { seg: 10 })
      .pop()
      .push()
      .move(-0.06, 0.09, 0)
      .cylinder(0.014, 0.014, 0.014, { seg: 10 })
      .pop()
      .pop();
    for (const [x, y, paint] of [
      [-0.1, 1.335, PAINT.red], [0.1, 1.335, PAINT.blue], [-0.045, 1.385, PAINT.blue], [0.045, 1.385, PAINT.red],
    ]) {
      b.push()
        .move(x, y, -0.178)
        .turnX(-Math.PI / 2 + 0.15)
        .paint(PAINT.ring)
        .cylinder(0.03, 0.028, 0.02, { seg: 16, bevel: 0.004 })
        .paint(paint)
        .push()
        .move(0, 0.018, 0)
        .cylinder(0.021, 0.018, 0.02, { seg: 14, bevel: 0.004 })
        .pop()
        .pop();
    }
    for (const s of SIDES) {
      b.paint(PAINT.hose).tube(
        [
          [0.1 * s, 1.335, -0.215], [0.15 * s, 1.3, -0.236], [0.215 * s, 1.21, -0.185], [0.255 * s, 1.14, -0.06],
          [0.25 * s, 1.1, 0.09], [0.215 * s, 1.1, 0.2],
        ],
        0.0135,
        { seg: 10 }
      );
    }
    b.paint(PAINT.ring)
      .push()
      .move(0, 1.505, 0)
      .torus(0.142, 0.015, { seg: 32, sides: 10 })
      .move(0, 0.021, 0)
      .torus(0.138, 0.011, { seg: 32, sides: 8 })
      .pop();
  }

  function helmet(b) {
    const C = [0, 1.695, 0.004];
    const R = 0.18;
    const half = 64;
    const low = -36;
    const high = 42;
    b.bone('head')
      .paint(PAINT.visor)
      .push()
      .move(C[0], C[1], C[2] - 0.004)
      .scale(0.955, 1, 1)
      .sphere(R * 0.965, { seg: 40, rings: 28, low: -62 })
      .pop();
    b.push()
      .move(...C)
      .paint(PAINT.shell)
      .sphere(R, { seg: 40, rings: 8, low: high, high: 90 })
      .sphere(R, { seg: 40, rings: 6, low: -66, high: low });
    const arc = [];
    for (let i = 0; i <= 14; i++) {
      const a = lerp(low, high, i / 14) * DEG;
      arc.push([R * Math.cos(a), R * Math.sin(a)]);
    }
    b.lathe(arc, { seg: 30, crease: 180, from: (-90 + half) * DEG, to: (270 - half) * DEG });
    const on = (yaw, pitch, r = R + 0.002) => [
      r * Math.sin(yaw * DEG) * Math.cos(pitch * DEG), r * Math.sin(pitch * DEG),
      -r * Math.cos(yaw * DEG) * Math.cos(pitch * DEG),
    ];
    const rim = [];
    for (let i = 0; i <= 12; i++) rim.push(on(lerp(-half, half, i / 12), high));
    for (let i = 1; i <= 8; i++) rim.push(on(half, lerp(high, low, i / 8)));
    for (let i = 1; i <= 12; i++) rim.push(on(lerp(half, -half, i / 12), low));
    for (let i = 1; i < 8; i++) rim.push(on(-half, lerp(low, high, i / 8)));
    b.paint(PAINT.suitDark).tube(rim, 0.0085, { seg: 8, closed: true });
    // aba contra o sol
    const brow = [];
    for (let i = 0; i <= 16; i++) {
      const yaw = lerp(-half - 6, half + 6, i / 16);
      brow.push([on(yaw, high + 3, R), on(yaw, high - 1, R + 0.045 * Math.cos(yaw * 0.95 * DEG))]);
    }
    b.paint(PAINT.shell);
    for (let i = 0; i < 16; i++) {
      const [p, q] = brow[i], [r, t] = brow[i + 1];
      b.quad(p, r, t, q).quad(q, t, r, p);
    }
    for (const s of SIDES) {
      // lanternas
      b.paint(PAINT.dark)
        .push()
        .move(0.172 * s, 0.058, -0.062)
        .turnX(-Math.PI / 2)
        .cylinder(0.021, 0.026, 0.05, { seg: 14, bevel: 0.004 })
        .paint(PAINT.lamp)
        .push()
        .move(0, 0.0495, 0)
        .cylinder(0.02, 0.02, 0.003, { seg: 14 })
        .pop()
        .pop();
      b.paint(PAINT.ring)
        .push()
        .move(0.181 * s, 0, 0.012)
        .turnZ(-s * Math.PI / 2)
        .cylinder(0.03, 0.026, 0.012, { seg: 16, bevel: 0.003 })
        .pop();
    }
    b.pop();
  }

  function arm(b, noise, s, i) {
    const x = ARM.x * s;
    const up = 'arm' + NAME[i];
    const low = 'fore' + NAME[i];
    const hand = 'hand' + NAME[i];
    b.bend('chest', up, [x * 0.86, ARM.shoulder, 0], [s * 0.6, -0.8, 0], 0.045)
      .paint(PAINT.suit)
      .push()
      .move(x * 0.9, ARM.shoulder - 0.005, 0)
      .turnZ(s * 0.35)
      .scale(1, 0.95, 1.02)
      .sphere(0.106, { seg: 22, rings: 14 })
      .pop();
    b.bone(up).push().move(x, ARM.shoulder, 0).sphere(0.0955, { seg: 22, rings: 14 }).pop(); // topo da manga, fechado
    b.bend(up, low, [x, ARM.elbow, 0], [0, -1, 0], 0.06);
    sleeve(b, noise, {
      x,
      from: ARM.shoulder + 0.005,
      to: ARM.wrist + 0.03,
      r0: 0.093,
      r1: 0.063,
      bellows: ARM.elbow,
      fold: 0.07,
    });
    b.bone(up);
    [PAINT.green, PAINT.yellow].forEach((p, k) => b.paint(p)
      .push()
      .move(x, 1.235 - k * 0.026, 0)
      .cylinder(0.0895 - k * 0.001, 0.0905 - k * 0.001, 0.02, { seg: 22, open: true })
      .pop());
    if (s < 0) {
      b.paint(PAINT.suit)
        .push()
        .move(x - 0.0975, 1.335, 0)
        .turnY(-Math.PI / 2)
        .decal('brasil')
        .plate(0.094, 0.066)
        .pop()
        .decal();
    }
    b.bone(low)
      .paint(PAINT.ring)
      .push()
      .move(x, ARM.wrist + 0.028, 0)
      .torus(0.06, 0.0095, { seg: 22, sides: 8 })
      .pop();
    // luva: punho, palma, quatro dedos meio fechados e o polegar
    b.bone(hand).paint(PAINT.glove).push().move(x, ARM.wrist, 0);
    b.loft(
      [
        [0.03, 0.053, 0.05], [0.0, 0.046, 0.042], [-0.03, 0.047, 0.034], [-0.07, 0.049, 0.03], [-0.1, 0.045, 0.026],
      ].map(
        ([y, rx, rz]) => LUA.MeshBuilder.ring(0, y, 0, rz, rx, { n: 2.6, seg: 16 })
      )
    );
    for (let f = 0; f < 4; f++) {
      const z = -0.034 + f * 0.0225;
      const l = [0.9, 1, 0.97, 0.8][f];
      const p = [
        [0, -0.092, z], [-0.003 * s, -0.092 - 0.03 * l, z], [-0.014 * s, -0.092 - 0.058 * l, z],
        [-0.031 * s, -0.092 - 0.076 * l, z],
      ];
      b.paint(PAINT.glove)
        .tube(p.slice(0, 3), 0.0125, { seg: 8 })
        .paint(PAINT.tip)
        .tube(p.slice(2), t => 0.0128 - 0.003 * t, { seg: 8 });
    }
    b.paint(PAINT.glove)
      .tube([[-0.012 * s, -0.022, -0.036], [-0.02 * s, -0.05, -0.062], [-0.026 * s, -0.082, -0.068]], 0.0145, {
        seg: 8,
      })
      .paint(PAINT.tip)
      .tube([[-0.026 * s, -0.082, -0.068], [-0.031 * s, -0.1, -0.066]], 0.0135, { seg: 8 })
      .pop();
  }

  function leg(b, noise, s, i) {
    const x = LEG.x * s;
    const up = 'thigh' + NAME[i];
    const low = 'shin' + NAME[i];
    const foot = 'foot' + NAME[i];
    b.bend('hips', up, [x, LEG.hip - 0.02, 0], [0, -1, 0], 0.07).paint(PAINT.suit);
    sleeve(b, noise, { x, from: 0.955, to: 0.72, r0: 0.106, r1: 0.104, fold: 0.05, squash: 1.12 });
    b.bend(up, low, [x, LEG.knee, 0], [0, -1, 0], 0.075);
    sleeve(
      b,
      noise,
      { x, from: 0.725, to: 0.17, r0: 0.104, r1: 0.084, bellows: LEG.knee, fold: 0.065, squash: 1.08 }
    );
    b.bone(up);
    [PAINT.green, PAINT.yellow].forEach((p, k) => b.paint(p)
      .push()
      .move(x, 0.735 - k * 0.026, 0)
      .scale(1, 1, 1.12)
      .cylinder(0.1125, 0.1125, 0.02, { seg: 24, open: true })
      .pop());
    // bolso
    b.paint(PAINT.suitDark)
      .push()
      .move(x + 0.103 * s, 0.655, 0)
      .turnZ(-s * 0.04)
      .box(0.034, 0.15, 0.12, 0.012, 2)
      .pop()
      .push()
      .move(x + 0.121 * s, 0.7, 0)
      .box(0.01, 0.045, 0.124, 0.004, 1)
      .pop();
    // joelheira
    b.bend(up, low, [x, LEG.knee, 0], [0, -1, 0], 0.075)
      .paint(PAINT.suitDark)
      .push()
      .move(x, LEG.knee + 0.012, -0.076)
      .scale(1, 1.25, 0.42)
      .sphere(0.066, { seg: 16, rings: 10 })
      .pop();
    // sobrebota lunar: cano, corpo e sola canelada
    b.bend(low, foot, [x, LEG.ankle + 0.03, 0], [0, -1, 0], 0.05).paint(PAINT.suitDark);
    b.loft(
      [
        [0.262, 0.091, 0.094, 0], [0.235, 0.096, 0.098, 0], [0.19, 0.088, 0.098, -0.008],
        [0.14, 0.079, 0.122, -0.034], [0.095, 0.075, 0.152, -0.062], [0.055, 0.074, 0.168, -0.071],
        [0.03, 0.072, 0.168, -0.071],
      ].map(([y, rx, rz, z]) => LUA.MeshBuilder.ring(x, y, z, rx, rz, { n: 2.5, seg: 24 }))
    );
    const sole = LUA.MeshBuilder.ring(x, 0, -0.071, 0.079, 0.176, { n: 2.7, seg: 28 }).map(p => [p[0], p[2]]);
    b.bone(foot).paint(PAINT.sole).prism(sole, 0.008, 0.042, 0.006);
    for (let k = 0; k < 9; k++) {
      b.push().move(x, 0.005, -0.215 + k * 0.036).box(0.132 - 0.02 * Math.abs(k - 4) / 4, 0.01, 0.017).pop();
    }
    b.paint(PAINT.suit).push().move(x, 0.125, -0.085).turnX(0.42).box(0.16, 0.022, 0.034, 0.006, 1).pop();
  }

  // ---- animação ------------------------------------------------------------------------------------------------
  /** Ângulo que obedece a uma mola amortecida: passa um pouco do ponto e volta. */
  class Spring {
    constructor(x) {
      this.x = x;
      this.v = 0;
    }

    update(target, dt, push = 0) {
      this.v += (SPRING.k * (target - this.x) - SPRING.c * this.v + push) * dt;
      return this.x += this.v * dt;
    }
  }

  class AstronautBody {
    static get BONES() { return BONES; }
    /** Medidas que as poses de astronaut-stunts.js também usam. */
    static get SHAPE() { return { SIDES, NAME, HIPS, CHEST, LEG, ARM }; }

    /** Monta a malha do traje. */
    static build() {
      const b = new LUA.MeshBuilder(BONES), noise = M.makeNoise(23);
      torso(b, noise);
      helmet(b);
      SIDES.forEach((s, i) => {
        arm(b, noise, s, i);
        leg(b, noise, s, i);
      });
      return b.build();
    }

    /** @param {(x: number, z: number) => number} groundAt altura do chão */
    constructor(groundAt) {
      this.groundAt = groundAt;
      this.rig = new LUA.Rig(BONES);
      this.feet = SIDES.map(() => new LUA.Foot(groundAt));
      this.fresh = true;
      this.arms = SIDES.map(() => ARMS.idle.map(a => new Spring(a * DEG)));
      this.clock = 0;
      this.slip = 0;
      /** 0: o mastro está nas costas · 1: na mão direita, em `spear` { at, q }, relativo ao corpo. */
      this.draw = 0;
      this.spear = null;
      this.smooth = {
        lean: LEAN.idle * DEG,
        roll: 0,
        twist: 0,
        lope: 0,
        move: 0,
        hip: 0,
        look: [0, 0],
        grip: 0,
        climb: 0,
      };
      this.last = [0, 0, 0];
      this.acc = [0, 0, 0];
      this.takeoff = null;
      this.kind = 'free';
      this.settle = new LUA.Settle(this.rig);
      /** Raiz do corpo no mundo, no último quadro. */
      this.root = { p: [0, 0, 0], q: Q.id() };
      this.view = { pos: [0, 1.7, 0], fwd: [0, 0, -1], up: [0, 1, 0] };
    }

    /** Esquece os apoios: use depois de mudar o corpo de lugar de uma vez. */
    reset() {
      this.fresh = true;
      this.kind = 'free';
      this.limbs = this.guide = this.memory = null;
      this.slip = this.draw = 0;
      this.settle.drop();
      return this;
    }

    /**
     * Avança a animação.
     * @param {number} dt
     * @param {{pos: number[], yaw: number, yawRate: number, vel: number[], grounded: boolean, crouch: number,
     * impact: number, gait: {mode: string, phase: number, lead: number}, tilt?: number[],
     * look?: {yaw: number, pitch: number}, effort?: number, action?: object, flip?: LUA.Flip, tumble?: LUA.Tumble,
     * rise?: LUA.Rise}} s estado do Walker, para onde a cabeça olha (relativo ao corpo), o mortal, a queda ou o
     * levantar, se houver, e a ação em curso:
     * { type: 'plant' | 'lift', t, grips: [esquerda, direita] } · { type: 'climb', feet: [e, d], hands: [e, d] } ·
     * { type: 'push', t, out, low, grips } (out: 0 a 1, quanto os braços já esticaram · low: 1 contra o robô) ·
     * { type: 'toss', t, whip, after, armed, hand, q, grips } (whip: 0 a 1, o braço indo para a frente · after: 0 a 1, o
     * corpo indo atrás dele · armed: a bandeira ainda está na mão `hand`, com a rotação `q`) · { type: 'balance', t, jolt } (jolt: de -1, tranco pela frente, a 1, pelas
     * costas) · { type: 'wave' | 'use' | 'shove' | 'cheer', t }
     * @returns {Array<{side: number, pos: number[], yaw: number, strength: number}>} passos dados neste quadro
     */
    update(dt, s) {
      const steps = [], kind = LUA.Stunts.kind(s), was = this.kind;
      this.clock += dt;
      this.slip = damp(this.slip, kind === 'flip' ? MOUNT.slip : 0, 9, dt);
      this.wield(dt, s);
      if (kind !== was) {
        this.kind = kind;
        if (kind === 'free') this.memory = null;
        this.settle.start(LUA.Stunts.SETTLE[kind]);
        if (was !== 'flip') this.last = s.vel;
      }
      const root = this.root = kind === 'free' ? this.stand(dt, s, steps) : LUA.Stunts.pose(kind, this, dt, s);
      this.settle.apply(dt, root.p, root.q);
      const { rig } = this;
      rig.solve(LUA.mat4.trs(root.p, root.q));
      this.view = {
        pos: rig.point('head', EYE),
        fwd: V.norm(rig.dir('head', [0, 0, -1])),
        up: V.norm(rig.dir('head', [0, 1, 0])),
      };
      return steps;
    }

    /** O mastro sai das costas para a mão de quem mira, e volta se ele desiste. */
    wield(dt, { action, pos, yaw }) {
      const armed = !!action && action.type === 'toss' && action.armed;
      this.draw = damp(this.draw, armed ? 1 : 0, 13, dt);
      if (!armed) return;
      const back = Q.y(-yaw);
      this.spear = { at: Q.rotate(back, V.sub(action.hand, pos)), q: Q.mul(back, action.q) };
    }

    /** De pé: parado, andando, correndo ou no ar. @returns {{p: number[], q: number[]}} raiz do corpo no mundo */
    stand(dt, s, steps) {
      const w = this.smooth;
      const turn = Q.y(s.yaw);
      const ahead = Q.rotate(turn, [0, 0, -1]);
      const right = Q.rotate(turn, [1, 0, 0]);
      const speed = Math.hypot(s.vel[0], s.vel[2]);
      const action = s.action || null;
      const climbing = !!action && action.type === 'climb';
      const body = { ...s, turn, ahead, right, speed, press: action && action.type === 'push' ? action.out : 0 };
      if (this.fresh) {
        this.feet.forEach((f, i) => {
          const n = this.neutral(body, i);
          f.place(n[0], n[1], s.yaw);
        });
        this.last = s.vel;
        this.fresh = false;
        this.takeoff = null;
      }
      if (dt > 0) this.acc = V.damp(this.acc, V.mul(V.sub(s.vel, this.last), 1 / Math.max(dt, 1 / 240)), 8, dt);
      this.last = s.vel;
      const loping = s.gait.mode === 'lope';
      w.lope = damp(w.lope, loping ? 1 : 0, 7, dt);
      w.move = damp(w.move, sat(speed / 1.2), 6, dt);
      w.climb = damp(w.climb, climbing ? 1 : 0, 9, dt);

      if (climbing) {
        this.feet.forEach((f, i) => f.carry(action.feet[i], s.yaw));
      } else if (!s.grounded) {
        this.fly(dt, body);
      } else {
        this.walk(dt, body, steps);
      }

      this.heels(dt, body);
      this.pelvis(dt, body, climbing);
      this.spine(dt, body, climbing);
      this.legs(body);
      this.reachArms(dt, body, action);
      return { p: s.pos, q: turn };
    }

    /**
     * Olho no mundo: câmera em primeira pessoa e lanternas.
     * @returns {{pos: number[], fwd: number[], up: number[]}}
     */
    head() { return this.view; }

    /**
     * Onde o pé i fica quando o corpo está parado em cima dele, adiantado de `lead` metros na direção da
     * velocidade.
     */
    neutral(b, i, lead = 0) {
      const k = b.speed > 0.05 ? lead / b.speed : 0, x = LEG.x * SIDES[i] * 1.06;
      return [b.pos[0] + b.right[0] * x + b.vel[0] * k, b.pos[2] + b.right[2] * x + b.vel[2] * k];
    }

    // ---- pés
    walk(dt, b, steps) {
      const { gait } = b;
      const hit = strength => (f, i) => steps.push({ side: i, pos: f.at, yaw: f.yaw, strength });
      // fim do voo
      if (this.takeoff) {
        this.takeoff = null;
        const strength = sat(0.45 + b.impact / 3.2);
        this.feet.forEach((f, i) => {
          f.land();
          hit(strength)(f, i);
        });
      }
      const walking = gait.mode === 'walk';
      const cycle = walking ? clamp(1.25 / Math.max(b.speed, 0.6), 0.62, 1.5) : 0.8;
      const DUTY = 0.62;
      this.feet.forEach((f, i) => {
        const other = this.feet[1 - i], phase = (gait.phase + i * 0.5) % 1;
        if (!f.up) {
          const home = this.neutral(b, i);
          const off = Math.hypot(home[0] - f.at[0], home[1] - f.at[2]);
          const twist = Math.abs(M.angle(f.yaw, b.yaw));
          if (walking && phase > DUTY && phase < 0.9 && !other.up && (off > 0.05 || twist > 0.12)) {
            f.lift((1 - phase) * cycle, 0.075 + 0.02 * b.speed);
          }
          // acerta a base ao parar
          else if (!walking
            && gait.mode !== 'lope'
            && !other.up
            && other.held > 0.06
            && (off > 0.09 || twist > 0.5)) {
            f.lift(0.34, 0.06);
          }
        }
        const left = (1 - f.t) * f.time;
        const target = this.neutral(b, i, b.speed * (left + DUTY * cycle * 0.5 * (walking ? 1 : 0)));
        const yaw = b.yaw - SIDES[i] * 0.1;
        if (f.update(dt, target, yaw)) hit(clamp(0.28 + b.speed * 0.12, 0.2, 0.6))(f, i);
      });
    }

    /** Voo: as pernas ficam para trás no impulso, recolhem no alto e esticam para a frente antes do toque. */
    fly(dt, b) {
      const back = Q.conj(b.turn);
      const { gait } = b;
      const p = gait.phase;
      const lope = gait.mode === 'lope';
      if (!this.takeoff) this.takeoff = this.feet.map(f => Q.rotate(back, V.sub(f.at, b.pos)));
      const local = Q.rotate(back, b.vel), stance = LUA.tune.stance_time;
      // o pé pousa do lado de onde vem o empurrão: atrás de quem acelera, à frente de quem freia
      const tilt = b.tilt || [0, 0];
      const pull = V.limit(V.mul(Q.rotate(back, [tilt[0], 0, tilt[1]]), HEEL_IN / LUA.tune.gravity), 0.36);
      this.feet.forEach((f, i) => {
        const lead = i === gait.lead ? 1 : -1;
        const reach = lope ? Math.min(0.46, b.speed * stance * 0.5) : 0.06;
        const dir = b.speed > 0.2 ? [local[0] / b.speed, local[2] / b.speed] : [0, -1];
        const land = [
          LEG.x * SIDES[i] * 1.1 + dir[0] * (reach + lead * 0.14 * (lope ? 1 : 0)) - pull[0], 0,
          dir[1] * (reach + lead * 0.14 * (lope ? 1 : 0)) - pull[2],
        ];
        const k = smooth(0.12, 0.92, p);
        const tuck = (lope ? 0.17 + 0.05 * lead : 0.13) * Math.sin(Math.PI * Math.min(1, p * 1.05));
        const rel = V.lerp(this.takeoff[i], land, k);
        rel[1] = Math.max(rel[1], 0) + tuck;
        const at = V.add(b.pos, Q.rotate(b.turn, rel)), floor = this.groundAt(at[0], at[2]);
        at[1] = Math.max(at[1], floor);
        // a bota sai do chão com o rumo em que estava plantada e acompanha o corpo no ar
        f.carry(at, M.dampAngle(f.yaw, b.yaw - SIDES[i] * 0.08, 11, dt));
      });
    }

    // ---- quadril: desce até as duas botas alcançarem o chão
    pelvis(dt, b, climbing) {
      const w = this.smooth;
      const sway = Math.sin(b.gait.phase * TAU) * w.move * (1 - w.lope);
      const breath = Math.sin(this.clock * 1.5) * 0.004;
      // quem acelera se inclina até a reta entre o pé e o corpo apontar para a soma da gravidade com o empurrão
      const tilt = b.tilt ? [b.tilt[0], 0, b.tilt[1]] : null, g = LUA.tune.gravity;
      const into = tilt
        ? clamp(Math.atan(V.dot(tilt, b.ahead) / g) * TILT.share, TILT.back, TILT.ahead)
        : clamp(V.dot(this.acc, b.ahead) * 0.025, -0.16, 0.16);
      const over = tilt
        ? clamp(-Math.atan(V.dot(tilt, b.right) / g) * TILT.share, -TILT.side, TILT.side)
        : clamp(-V.dot(this.acc, b.right) * 0.03, -0.2, 0.2);
      const lean = (lerp(lerp(LEAN.idle, LEAN.walk, w.move), LEAN.lope, w.lope)
        + LEAN.crouch * b.crouch * (b.grounded ? 1 : 0.3)) * DEG + into;
      const slope = b.grounded && !climbing ? this.slope(b) : 0;
      w.lean = damp(w.lean, climbing ? 0.1 : lean + slope * 0.35, 9, dt);
      w.roll = damp(w.roll, over - sway * 0.045, 9, dt);
      w.twist = damp(w.twist, sway * 0.1, 14, dt);
      this.hipQ = Q.mul(b.turn, Q.euler(w.twist, -w.lean * 0.45, w.roll * 0.6));
      // a inclinação leva o tronco para a frente; o quadril recua um pouco para o peso continuar sobre os pés
      const offset = [sway * 0.028, breath, 0.05 * Math.sin(w.lean) + 0.1 * b.crouch - PRESS.hips * b.press];
      const want = 0.965 - 0.03 * w.move - 0.3 * b.crouch * (b.grounded ? 1 : 0.35);
      // o mais alto que o quadril pode ficar com as botas onde estão; a que vem descendo vai contando aos poucos
      let limit = 9;
      if (b.grounded || climbing) for (let i = 0; i < 2; i++) {
        const ankle = this.ankle(b, i);
        const side = Q.rotate(this.hipQ, [LEG.x * SIDES[i], LEG.hip - HIPS[1], 0]);
        const base = V.add(b.pos, Q.rotate(b.turn, [offset[0], 0, offset[2]]));
        const dx = ankle[0] - base[0] - side[0];
        const dz = ankle[2] - base[2] - side[2];
        const flat = Math.min(Math.hypot(dx, dz), REACH * 0.8);
        const f = this.feet[i];
        const top = ankle[1] + Math.sqrt(REACH * REACH - flat * flat) - side[1] - b.pos[1];
        limit = Math.min(limit, f.up && !climbing ? lerp(Math.max(want, top), top, smooth(0.35, 1, f.t)) : top);
      }
      w.hip = Math.min(w.hip ? damp(w.hip, Math.min(want, limit), 10, dt) : want, limit);
      this.hipP = V.add(b.pos, Q.rotate(b.turn, [offset[0], clamp(w.hip, 0.5, 1) + offset[1], offset[2]]));
      const local = Q.rotate(Q.conj(b.turn), V.sub(this.hipP, b.pos));
      this.rig.move('hips', V.sub(local, HIPS)).rot('hips', Q.mul(Q.conj(b.turn), this.hipQ));
    }

    /** Inclinação da ladeira na direção em que o corpo aponta (rad, positiva subindo). */
    slope(b) {
      const d = 0.5;
      return Math.atan(
        (this.groundAt(b.pos[0] + b.ahead[0] * d, b.pos[2] + b.ahead[2] * d)
          - this.groundAt(b.pos[0] - b.ahead[0] * d, b.pos[2] - b.ahead[2] * d)) / (2 * d)
      );
    }

    /** Quanto o calcanhar sobe: a perna que fica para trás gira em volta da ponta da bota. */
    heels(dt, b) {
      for (const f of this.feet) {
        const ahead = Q.rotate(Q.y(f.yaw), [0, 0, -1]);
        const behind = V.dot(V.sub(b.pos, f.at), ahead);
        const p = b.gait.phase;
        const want = this.takeoff ? 0.75 * (1 - smooth(0, 0.55, p)) - 0.22 * smooth(0.6, 0.95, p)
          : f.up ? 0.5 * Math.sin(Math.PI * Math.min(f.t * 1.4, 1)) * (1 - f.t)
            : sat((behind - 0.1) / 0.42) * 0.95;
        f.heel = damp(f.heel || 0, want, 22, dt);
      }
    }

    /** Tornozelo no mundo. */
    ankle(b, i) {
      const f = this.feet[i];
      const turn = Q.y(f.yaw);
      const tilt = f.up ? Q.id() : Q.between([0, 1, 0], LUA.slopeAt(this.groundAt, f.at[0], f.at[2], 0.12));
      const foot = Q.mul(Q.mul(tilt, turn), Q.x(-f.heel));
      this['footQ' + i] = foot;
      const toe = V.add(f.at, Q.rotate(Q.mul(tilt, turn), [0, 0, -LEG.toe]));
      return V.add(toe, Q.rotate(foot, [0, LEG.ankle, LEG.toe]));
    }

    legs(b) {
      for (let i = 0; i < 2; i++) {
        const hip = V.add(this.hipP, Q.rotate(this.hipQ, [LEG.x * SIDES[i], LEG.hip - HIPS[1], 0]));
        const ankle = this.ankle(b, i);
        const front = V.norm(V.add(b.ahead, V.mul(b.right, SIDES[i] * 0.16)));
        const { mid, end } = LUA.ik2(hip, ankle, front, LEG.upper, LEG.lower);
        const across = V.norm(V.cross(front, [0, 1, 0]));
        const up = Q.aimHinge(V.sub(mid, hip), across);
        const low = Q.aimHinge(V.sub(end, mid), across);
        const n = NAME[i];
        this.rig.rot('thigh' + n, Q.mul(Q.conj(this.hipQ), up))
          .rot('shin' + n, Q.mul(Q.conj(up), low))
          .rot('foot' + n, Q.mul(Q.conj(low), this['footQ' + i]));
      }
    }

    // ---- tronco, cabeça e braços
    spine(dt, b, climbing) {
      const w = this.smooth;
      const look = b.look || { yaw: 0, pitch: 0 };
      const effort = b.effort || 0;
      const breath = Math.sin(this.clock * lerp(1.5, 3.2, effort)) * lerp(0.008, 0.02, effort);
      const bow = b.press * (PRESS.lean + PRESS.stoop * (b.press && b.action.low)) + this.bowing(b.action);
      const spine = Q.euler(-w.twist * 1.8 + this.coil(b.action), -w.lean * 0.6 - breath - bow, -w.roll * 0.5);
      this.chestQ = Q.mul(this.hipQ, spine);
      this.chestP = V.add(this.hipP, Q.rotate(this.hipQ, V.sub(CHEST, HIPS)));
      w.look[0] = damp(w.look[0], clamp(look.yaw, -1.2, 1.2), 12, dt);
      w.look[1] = damp(w.look[1], clamp(look.pitch, -0.8, 0.8), 12, dt);
      const steady = Q.mul(Q.conj(this.chestQ), b.turn); // a cabeça compensa a inclinação do tronco
      this.rig.rot('chest', spine).rot(
        'head', Q.mul(Q.slerp(Q.id(), steady, climbing ? 0.3 : 0.8), Q.euler(w.look[0], w.look[1]))
      );
    }

    /** Quanto o tronco gira no arremesso (rad): o ombro direito vai para trás e depois passa à frente. */
    coil(action) {
      if (!action || action.type !== 'toss') return 0;
      return (HURL.wind * this.draw * (1 - action.whip) + HURL.follow * action.after) * (1 - smooth(0.6, 1, action.t));
    }

    /** Quanto o gesto dobra o tronco para a frente (rad): o esforço no mastro, ou o tranco de um empurrão. */
    bowing(action) {
      if (!action) return 0;
      if (action.type === 'toss') return lerp(HURL.back * this.draw, HURL.bow, action.whip) * (1 - smooth(0.5, 1, action.t));
      if (action.type === 'plant') return 0.34 * this.pushing(action.t);
      if (action.type !== 'balance' || !action.jolt) return 0;
      const k = action.t / JOLT.time;
      return k < 1 ? JOLT.lean * action.jolt * Math.sin(Math.PI * k) * (1 - k * 0.5) : 0;
    }

    /** Três empurrões para enterrar o mastro, de 0 a 1. */
    pushing(t) {
      const k = sat((t - 0.1) / 0.46);
      return k > 0 && k < 1 ? Math.max(0, Math.sin(k * 3 * TAU - Math.PI / 2) * 0.5 + 0.5) : 0;
    }

    reachArms(dt, b, action) {
      const w = this.smooth;
      const type = action && action.type;
      const rising = !b.grounded ? smooth(-0.6, 1.6, b.vel[1]) : 0;
      const swing = Math.sin(b.gait.phase * TAU) * w.move * (1 - w.lope) * 17;
      const grip = type === 'plant' ? smooth(0, 0.1, action.t) * (1 - smooth(0.88, 1, action.t))
        : type === 'lift' ? smooth(0, 0.3, action.t) * (1 - smooth(0.5, 0.7, action.t))
          : type === 'climb' ? 1
            : type === 'push' ? smooth(0, 0.08, action.t) * (1 - smooth(0.8, 1, action.t))
              : type === 'toss' ? 1 - smooth(0.4, 0.9, action.t)
                : 0;
      w.grip = damp(w.grip, grip, type === 'push' ? 45 : type === 'plant' || type === 'toss' ? 20 : 10, dt);
      if (grip > 0) this.held = action.grips || action.hands;
      // enquanto o mastro sai das costas, a mão vai buscá-lo onde ele estiver
      if (type === 'toss' && action.armed && this.hilt) {
        this.held = [this.held[0], V.lerp(V.add(b.pos, Q.rotate(b.turn, this.hilt)), action.hand, smooth(0.6, 1, this.draw))];
      }
      SIDES.forEach((s, i) => {
        const n = NAME[i];
        const pose = [0, 1, 2].map(k => {
          let a = lerp(lerp(ARMS.idle[k], ARMS.walk[k], w.move), ARMS.lope[k], w.lope);
          a = lerp(a, ARMS.crouch[k], b.grounded ? b.crouch * (1 - w.lope * 0.6) : 0);
          a = lerp(a, ARMS.rise[k], rising * (b.gait.mode === 'air' ? 1 : 0.35));
          if (k === 0) a += swing * s * -1;
          if (i === 1 && (type === 'wave' || type === 'use')) {
            const q = smooth(0, 0.16, action.t) * (1 - smooth(0.84, 1, action.t));
            a = lerp(a, ARMS[type][k] + (type === 'wave' && k === 2 ? 26 * Math.sin(action.t * 26) : 0), q);
          }
          if (type === 'shove') { // empurrão: as duas mãos para a frente, de uma vez
            a = lerp(a, ARMS.shove[k], smooth(0, 0.14, action.t) * (1 - smooth(0.45, 1, action.t)));
          }
          if (type === 'cheer') {
            const q = smooth(0, 0.14, action.t) * (1 - smooth(0.86, 1, action.t));
            a = lerp(a, ARMS.cheer[k] + (k === 1 ? 9 * Math.sin(action.t * 30) : 0), q);
          }
          if (type === 'balance') { // tropeçou: os braços abrem e giram para segurar o corpo
            const q = smooth(0, 0.12, action.t) * (1 - smooth(0.65, 1, action.t));
            a = lerp(a, ARMS.balance[k] + (k === 0 ? 44 * Math.sin(action.t * 19 + i * 2.4) : 0), q);
          }
          return a * DEG;
        });
        const lift = clamp(-b.vel[1] * 0.9, -2, 3) * (b.grounded ? 0 : 1);
        const a = this.arms[i];
        const [pitch, out, bend] = [
          a[0].update(pose[0], Math.min(dt, 1 / 30), -V.dot(this.acc, b.ahead) * 0.5),
          a[1].update(pose[1], Math.min(dt, 1 / 30), lift), a[2].update(pose[2], Math.min(dt, 1 / 30)),
        ];
        let up = Q.chain(this.chestQ, Q.z(s * out), Q.x(pitch)), low = Q.mul(up, Q.x(Math.max(0.05, bend)));
        if (w.grip > 0.001 && this.held) {
          const shoulder = V.add(this.chestP, Q.rotate(this.chestQ, V.sub([ARM.x * s, ARM.shoulder, 0], CHEST)));
          const pole = Q.rotate(b.turn, [s * 0.75, -0.8, 0.45]);
          const { mid, end } = LUA.ik2(shoulder, this.held[i], pole, ARM.upper, ARM.lower + ARM.palm);
          up = Q.slerp(up, Q.aimHinge(V.sub(mid, shoulder), b.right), w.grip);
          low = Q.slerp(low, Q.aimHinge(V.sub(end, mid), b.right), w.grip);
        }
        this.rig.rot('arm' + n, Q.mul(Q.conj(this.chestQ), up))
          .rot('fore' + n, Q.mul(Q.conj(up), low))
          .rot('hand' + n, b.press ? this.palmOut(low, b, s) : Q.id());
      });
    }

    /** A mão espalmada contra o corpo do outro: dedos para cima e a palma para a frente. @param {number[]} low antebraço */
    palmOut(low, b, s) {
      const flat = Q.mul(b.turn, Q.mul(Q.x(90 * DEG + PRESS.wrist), Q.y(-s * 90 * DEG)));
      return Q.slerp(Q.id(), Q.mul(Q.conj(low), flat), smooth(0.1, 0.7, b.press));
    }

    /**
     * Encaixe da bandeira que o corpo leva, no mundo: nas costas, na mão de quem mira ou no caminho entre as duas, que
     * passa por fora do ombro.
     */
    mount() {
      const back = Q.mul(this.rig.turn('chest'), MOUNT.turn);
      const mount = LUA.Flag.mount(V.sub(this.rig.point('chest', MOUNT.at), Q.rotate(back, [0, this.slip, 0])), back);
      const k = smooth(0, 1, this.draw), grip = [0, LUA.Toss ? LUA.Toss.MIDDLE : 0, 0];
      const { p, q: turn } = this.root, middle = V.add(mount.pos, Q.rotate(back, grip));
      this.hilt = Q.rotate(Q.conj(turn), V.sub(middle, p));
      mount.side = Q.rotate(turn, [HURL.wide * 1.7, 0, 0]);
      if (k < 1e-3 || !this.spear) return mount;
      const q = Q.slerp(back, Q.mul(turn, this.spear.q), k), wide = [HURL.wide * Math.sin(Math.PI * k), 0, 0];
      const hand = V.add(V.lerp(middle, V.add(p, Q.rotate(turn, this.spear.at)), k), Q.rotate(turn, wide));
      this.hilt = Q.rotate(Q.conj(turn), V.sub(hand, p));
      return { pos: V.sub(hand, Q.rotate(q, grip)), q };
    }

    /** Centro da palma da mão i no mundo. */
    palm(i) { return this.rig.point('hand' + NAME[i], [ARM.x * SIDES[i], ARM.wrist - ARM.palm, 0]); }
  }

  LUA.AstronautBody = AstronautBody;

  /** Números do Walker para o astronauta, lidos dos ajustes. */
  LUA.astronautSpec = () => {
    const T = LUA.tune;
    return {
      mass: T.body_mass,
      walk: T.walk_speed,
      run: T.lope_speed,
      hop: T.lope_hop,
      brake: T.brake_hop,
      stance: T.stance_time,
      traction: T.traction,
      grip: T.grip,
      airGrip: T.air_grip,
      jumpMin: T.jump_min,
      jumpMax: T.jump_max,
      charge: T.jump_charge,
      turn: 9,
      spin: 5.5,
      twist: 30,
      radius: 0.36,
      height: 1.85,
      stride: 1.25,
      firstStep: 0.42, // o primeiro pé já está quase subindo, senão a perna de trás estica demais
    };
  };

  // ---- vitrine: ?model=astronaut&anim=idle|walk|lope|jump|plant|wave&t=segundos ----------------------------------
  LUA.showcase = LUA.showcase || {};
  LUA.showcase.astronaut = stage => {
    const built = AstronautBody.build();
    const ground = (x, z) => stage.terrain.height(x, z);
    const mesh = LUA.gl.model(stage.gl, built);
    console.log(`astronauta: ${built.triangles} triângulos, ${built.count} vértices, ${BONES.length} ossos`);
    const object = { mesh, rig: null, dust: 0.55, dustTop: 0.8, glow: 3 };
    return {
      objects: [object],
      update(t, p) {
        const walker = new LUA.Walker({ terrain: stage.terrain, spec: LUA.astronautSpec() }).place(
          p.x0 || 0, p.z0 || 0, (p.face || 0) * DEG
        );
        const body = new AstronautBody(ground);
        const anim = p.anim || 'idle';
        const dir = Q.rotate(Q.y((p.face || 0) * DEG), [0, 0, -1]);
        const move = anim === 'walk' || anim === 'lope' ? [dir[0], dir[2]] : [0, 0];
        const T = Math.max(t, 1 / 60);
        for (let now = 0; now < T - 1e-6; now += 1 / 60) {
          walker.update(1 / 60, { move, run: anim === 'lope', jump: anim === 'jump' && now < 0.5 }, LUA.tune.gravity);
          const pole = V.add(walker.pos, V.mul(dir, 0.42));
          const k = Math.max(0, 1 - now / 1.2) * 0.35;
          const action = anim === 'plant' ? {
            type: 'plant',
            t: sat(now / 2.2),
            grips: [V.add(pole, [0, 1.32 + k, 0]), V.add(pole, [0, 1.02 + k, 0])],
          }
            : anim === 'wave' ? { type: 'wave', t: (now / 3) % 1 }
              : null;
          body.update(1 / 60, { ...walker, yawRate: walker.yawRate, action, look: { yaw: 0, pitch: 0 } });
        }
        object.rig = body.rig;
        p.x = walker.pos[0];
        p.z = walker.pos[2];
        if (p.follow) p.y = walker.pos[1] - ground(p.x, p.z) + 1;
      },
    };
  };
})();
