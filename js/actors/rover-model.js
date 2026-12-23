// PROTOTYPE - NOT FOR PRODUCTION
// O corpo do jipe: chassi de tubos, quatro rodas de malha de arame com garras em V, para-lamas, dois bancos de lona, o
// painel com o manche no meio, baterias embrulhadas na frente, uma antena que procura a Terra, uma câmera de TV que olha
// em volta e o bagageiro atrás. Vazio ele é laranja; com alguém no banco, os para-lamas ficam nas cores da nação dele.
//
// As medidas são as de rover.js, que decide onde o corpo está; aqui os ossos só mostram a mola, o volante e o giro de cada
// roda. Origem no chão, no meio das rodas; frente em -Z.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, V = LUA.v3, Q = LUA.quat, { TAU, DEG, clamp, damp } = M;
  const { wheel: R, axle: L, half: W } = LUA.Rover.SHAPE;

  // ---- medidas (m) ---------------------------------------------------------------------------------------------------
  const CORNERS = [['FL', -1, -1], ['FR', 1, -1], ['RL', -1, 1], ['RR', 1, 1]]; // na ordem de rover.wheels
  const hubOf = (sx, sz) => [W * sx, R, L * sz];
  const RAIL = 0.42, FLOOR = 0.446; // altura do meio dos tubos do chassi e do piso
  const STICK = [0, 0.71, -0.14], DISH = [0.35, 1.5, -1.36], EYE = [-0.35, 0.88, -1.44];
  /**
   * Quem dirige, no banco da direita: o quadril, os tornozelos em cima do piso e a alça de fora. O manche fica no meio, e
   * serve a quem sentar de qualquer lado. hold: do punho que a mão fecha até o meio da palma dela, na mão direita
   */
  const SEAT = { hip: [0.42, 0.757, 0.1], ankle: [0.125, FLOOR + 0.108, -0.47], rail: [0.76, 0.86, -0.24], hold: [0.045, 0, 0.025] };
  /** Onde se fica de pé para subir, ou se desce: ao lado do banco, entre as duas rodas. */
  const DOOR = [1.42, 0, 0.12];
  const GRIP = 0.1;   // m da junta do manche até onde a mão fecha
  const LEAN = 17 * DEG; // o quanto o manche deita no fim do curso

  const BONES = [
    { name: 'body', at: [0, 0, 0] },
    ...CORNERS.flatMap(([name, sx, sz]) => [
      { name: 'hub' + name, parent: 'body', at: hubOf(sx, sz) },
      { name: 'wheel' + name, parent: 'hub' + name, at: hubOf(sx, sz) },
    ]),
    { name: 'stick', parent: 'body', at: STICK },
    { name: 'dish', parent: 'body', at: DISH },
    { name: 'eye', parent: 'body', at: EYE },
  ];

  const PAINT = {
    frame: { color: '#b3b5b6', metal: 0.85, rough: 0.42 },
    plate: { color: '#9a9c9d', metal: 0.8, rough: 0.5 },
    dark: { color: '#24262a', metal: 0.3, rough: 0.55 },
    motor: { color: '#6d6f73', metal: 0.8, rough: 0.45 },
    wire: { color: '#b2b4b7', metal: 0.9, rough: 0.4 },
    tread: { color: '#8f8a80', metal: 0.8, rough: 0.5 },
    disc: { color: '#c09a55', metal: 0.9, rough: 0.36 },
    hole: { color: '#15161a', rough: 0.8 },
    shell: { color: '#bd6f2c', rough: 0.45, team: 1 },
    stripe: { color: '#d3cfc2', rough: 0.45, team: 2 },
    web: { color: '#8d8877', rough: 0.9, cloth: 0.25, team: 5 },
    gold: { color: '#cf9a3e', metal: 1, rough: 0.3, foil: 1 },
    silver: { color: '#c3c6ca', metal: 1, rough: 0.28, foil: 0.9 },
    mirror: { color: '#dfe3e8', metal: 1, rough: 0.06 },
    white: { color: '#cbc8bd', rough: 0.55 },
    bag: { color: '#c4c1b6', rough: 0.9, cloth: 0.9 },
    grip: { color: '#1b1c1f', rough: 0.85 },
    mesh: { color: '#b98f3c', metal: 0.9, rough: 0.42 },
    lens: { color: '#07090c', rough: 0.06 },
    lamp: { color: '#fff4d8', glow: 1 },
    red: { color: '#a8231c', rough: 0.35 },
  };

  LUA.atlas.add('painel', 240, 160, (c, w, h) => { // os instrumentos na frente de quem dirige
    c.fillStyle = '#b7b8b4';
    c.fillRect(0, 0, w, h);
    const dial = (x, y, r, from, to, at) => {
      c.fillStyle = '#111317';
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      c.strokeStyle = '#e9ece8';
      c.lineWidth = 2;
      for (let k = 0; k <= 8; k++) {
        const a = from + (to - from) * k / 8;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72);
        c.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
        c.stroke();
      }
      c.strokeStyle = '#ff9d3c';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(at) * r * 0.8, y + Math.sin(at) * r * 0.8);
      c.stroke();
    };
    dial(52, 52, 40, 0, TAU, -1.1);
    dial(188, 52, 40, 2.4, 7, 3.6);
    c.fillStyle = '#111317';
    for (const y of [20, 48, 76]) c.fillRect(100, y, 40, 18);
    c.fillStyle = '#8dffb0';
    c.font = 'bold 14px monospace';
    ['118', '2.4', '0.9'].forEach((t, k) => c.fillText(t, 106, 34 + k * 28));
    for (let k = 0; k < 4; k++) dial(36 + k * 30, 122, 13, 2.4, 7, 5.4 + k * 0.4);
    c.fillStyle = '#2b2d32';
    for (let k = 0; k < 6; k++) c.fillRect(156 + k * 13, 112, 6, 20);
    c.fillStyle = '#a3211b';
    c.fillRect(156, 138, 71, 6);
  });
  LUA.atlas.add('placa', 128, 44, (c, w, h) => {
    c.fillStyle = '#d8d5ca';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#1c1e22';
    c.lineWidth = 3;
    c.strokeRect(3, 3, w - 6, h - 6);
    c.font = 'bold 25px "Arial Narrow", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('LUA 1972', w / 2, h / 2 + 2);
  });

  // ---- malha -----------------------------------------------------------------------------------------------------------
  /** Cano dobrado: curva suave que passa por todos os pontos (Catmull-Rom). */
  function bent(points, n = 5) {
    const at = i => points[clamp(i, 0, points.length - 1)], out = [];
    for (let i = 0; i + 1 < points.length; i++) for (let k = 0; k < n; k++) {
      const t = k / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push(b.map((v, j) => v + 0.5 * t * (
        c[j] - a[j] + t * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + t * (3 * (v - c[j]) + d[j] - a[j]))
      )));
    }
    return [...out, points[points.length - 1]];
  }

  // perfil do pneu, de um aro ao outro: [para o lado, raio]
  const TIRE = [
    [-0.088, 0.218], [-0.111, 0.268], [-0.115, 0.322], [-0.1, 0.366], [-0.058, 0.391], [0, 0.397],
    [0.058, 0.391], [0.1, 0.366], [0.115, 0.322], [0.111, 0.268], [0.088, 0.218],
  ];
  const WIRES = 44, TWIST = 38 * DEG;          // fios de cada família e quanto cada um anda em volta de um aro ao outro
  const TREAD = { count: 16, half: 0.046, skew: 0.17, wide: 0.094, thick: 0.011 }; // garras: rad, rad, m, m

  const DISC = [[0, 0.055], [0.045, 0.055], [0.058, 0.042], [0.07, -0.012], [0.125, -0.018], [0.19, 0.04], [0.219, 0.062]];
  const SOLE = TIRE.slice(2, -2); // a parte de fora, que toca o chão
  /** Raio do pneu a `x` metros do meio dele. */
  function crown(x) {
    const i = Math.max(1, SOLE.findIndex(([at]) => at >= x)), [a, b] = [SOLE[i - 1], SOLE[i]];
    return M.lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
  }

  /** Roda da ponta `name`, do lado `s`: malha, garras, disco e o quadro de dentro, que segura quando a malha amassa. */
  function wheel(b, name, at, s) {
    b.bone('wheel' + name).push().move(...at).paint(PAINT.wire);
    for (const way of [-1, 1]) for (let k = 0; k < WIRES; k++) {
      b.tube(TIRE.map(([x, r], i) => {
        const a = TAU * k / WIRES + way * TWIST * (i / (TIRE.length - 1) - 0.5);
        return [x, r * Math.cos(a), r * Math.sin(a)];
      }), 0.0026, { seg: 3, caps: false });
    }
    b.paint(PAINT.tread);
    for (let k = 0; k < TREAD.count; k++) for (const side of [-1, 1]) for (const [from, to] of [[0, 0.5], [0.5, 1]]) {
      const corner = (t, edge, up) => {
        const x = side * t * TREAD.wide, r = crown(x) + up, a = TAU * k / TREAD.count + TREAD.skew * t + edge * TREAD.half;
        return [x, r * Math.cos(a), r * Math.sin(a)];
      };
      const face = up => [corner(from, -1, up), corner(to, -1, up), corner(to, 1, up), corner(from, 1, up)];
      b.block(face(TREAD.thick), face(0));
    }
    b.turnZ(-s * Math.PI / 2) // daqui em diante +Y aponta para fora do jipe
      .paint(PAINT.disc)
      .lathe(DISC.map(([r, y]) => [r, y - 0.005]), { seg: 32 }) // a face de dentro e a de fora
      .lathe([...DISC].reverse(), { seg: 32 })
      .lathe([[0.219, -0.088], [0.219, 0.088]], { seg: 32 })
      .paint(PAINT.plate)
      .lathe([[0.3, -0.05], [0.306, -0.056], [0.306, 0.056], [0.3, 0.05], [0.3, -0.05]], { seg: 32 });
    for (const y of [-0.088, 0.088]) b.push().move(0, y, 0).torus(0.221, 0.008, { seg: 32, sides: 6 }).pop();
    for (let k = 0; k < 9; k++) {
      const a = TAU * k / 9;
      b.paint(PAINT.plate).tube(
        [[-0.082, 0.222], [-0.05, 0.285], [0, 0.303], [0.05, 0.285], [0.082, 0.222]]
          .map(([y, r]) => [r * Math.cos(a), y, r * Math.sin(a)]),
        0.0055,
        { seg: 4, caps: false }
      );
      b.push().turnY(-a)
        .paint(PAINT.hole).push().move(0.157, 0.0115, 0).turnZ(41.7 * DEG).cylinder(0.021, 0.021, 0.002, { seg: 12 }).pop()
        .paint(PAINT.frame).push().move(0.096, -0.016, 0).cylinder(0.008, 0.008, 0.009, { seg: 6 }).pop()
        .pop();
    }
    b.pop();
  }

  /** O que esterça e sobe com a roda, mas não gira: motor, freio e para-lama. */
  function hub(b, name, at, s, front) {
    b.bone('hub' + name)
      .push().move(...at).turnZ(s * Math.PI / 2) // +Y para dentro
      .paint(PAINT.motor).push().move(0, 0.092, 0).cylinder(0.098, 0.086, 0.13, { seg: 20, bevel: 0.012 }).pop()
      .paint(PAINT.dark).push().move(0, 0.222, 0).cylinder(0.052, 0.044, 0.045, { seg: 16, bevel: 0.008 }).pop();
    for (let k = 0; k < 4; k++) b.paint(PAINT.frame).push().move(0, 0.115 + k * 0.026, 0).torus(0.096 - k * 0.0025, 0.0055, { seg: 20, sides: 5 }).pop();
    b.pop().push().move(...at).turnZ(Math.PI / 2); // [r cos a, y, r sin a]: a = 0 em cima, positivo para trás
    const [from, to] = (front ? [-60, 68] : [-56, 86]).map(a => a * DEG), at2 = (r, y, a) => [r * Math.cos(a), y, r * Math.sin(a)];
    b.paint(PAINT.shell)
      .lathe([
        [0.45, -0.146], [0.45, -0.152], [0.469, -0.152], [0.478, -0.14], [0.478, 0.14], [0.469, 0.152], [0.45, 0.152], [0.45, 0.146],
        [0.464, 0.146], [0.472, 0.136], [0.472, -0.136], [0.464, -0.146], [0.45, -0.146],
      ], { seg: 20, crease: 50, from, to })
      .paint(PAINT.stripe)
      .lathe([[0.4795, -0.042], [0.4795, 0.042]], { seg: 20, from, to });
    for (const a of [from, to]) b.paint(PAINT.shell).strut(at2(0.468, -0.15, a), at2(0.468, 0.15, a), 0.0095, { seg: 6 });
    for (const a of [-34 * DEG, 34 * DEG]) {
      b.paint(PAINT.frame).tube(bent([at2(0.462, s * 0.13, a), at2(0.4, s * 0.185, a * 0.9), at2(0.07, s * 0.2, a)], 4), 0.0085, { seg: 6 });
    }
    b.pop();
  }

  /** Braços da suspensão, amortecedor e a biela que vira a roda: um lado preso ao chassi, o outro ao cubo. */
  function arms(b, name, [, , z], sx, sz) {
    const link = (from, to, r) => b.span('body', 'hub' + name, from, to).strut(from, to, r, { seg: 8 });
    const end = y => [sx * 0.7, y, z];
    b.paint(PAINT.frame);
    for (const dz of [-0.17, 0.17]) {
      link([sx * 0.41, 0.375, z + dz], end(0.35), 0.014);
      link([sx * 0.41, 0.52, z + dz * 0.8], end(0.47), 0.012);
    }
    const top = [sx * 0.4, 0.655, z - sz * 0.06], low = [sx * 0.63, 0.375, z];
    link(top, low, 0.011);
    b.paint(PAINT.dark).span('body', 'hub' + name, top, low).strut(top, V.lerp(top, low, 0.55), 0.021, { seg: 10 });
    b.paint(PAINT.motor);
    link([sx * 0.26, 0.43, z - sz * 0.25], [sx * 0.72, 0.42, z - sz * 0.17], 0.009);
  }

  function frame(b) {
    b.bone('body').paint(PAINT.frame);
    const across = (x, z, r = 0.019) => b.strut([-x, RAIL, z], [x, RAIL, z], r);
    for (const s of [-1, 1]) {
      b.strut([s * 0.7, RAIL, -0.7], [s * 0.7, RAIL, 0.66], 0.024, { seg: 12 });
      b.strut([s * 0.42, RAIL, -1.5], [s * 0.42, RAIL, 1.5], 0.022, { seg: 12 });
      for (const z of [-1, 1]) b.strut([s * 0.41, 0.375, z * 1.36], [s * 0.41, 0.655, z * 1.1], 0.013);
      for (const z of [-1.09, 1.09]) b.strut([s * 0.41, RAIL, z], [s * 0.41, 0.655, z], 0.015);
      // alça de fora: ajuda a subir, e é onde a mão que não dirige se segura
      const [x, y, z] = SEAT.rail, out = p => [s * p[0], p[1], p[2]];
      b.paint(PAINT.frame).tube(bent([
        [x - 0.06, RAIL, z - 0.17], [x - 0.012, 0.62, z - 0.075], [x, y - 0.1, z], [x, y + 0.07, z], [x - 0.012, y + 0.125, z + 0.05],
        [x - 0.03, y + 0.06, z + 0.13], [x - 0.05, 0.62, z + 0.2], [x - 0.06, RAIL, z + 0.24],
      ].map(out), 4), 0.0125, { seg: 10 });
      b.paint(PAINT.grip).strut(out([x, y - 0.065, z]), out([x, y + 0.06, z]), 0.0165, { seg: 10 }).paint(PAINT.frame);
    }
    for (const z of [-0.7, 0.02, 0.66]) across(0.7, z);
    for (const z of [-1.5, 1.5]) across(0.42, z);
    for (const s of [-1, 1]) { // para-choques
      b.tube(bent([[-0.6, 0.52, s * 1.47], [-0.5, 0.52, s * 1.545], [0, 0.52, s * 1.565], [0.5, 0.52, s * 1.545], [0.6, 0.52, s * 1.47]], 4), 0.019, { seg: 10 });
      for (const x of [-0.4, 0.4]) b.strut([x, RAIL, s * 1.48], [x, 0.52, s * 1.55], 0.014);
    }
    const floor = (w, l, z) => b.push().move(0, FLOOR - 0.006, z).box(w, 0.012, l, 0.004, 1).pop();
    b.paint(PAINT.plate);
    floor(1.38, 1.36, -0.02);
    floor(0.82, 0.8, -1.1);
    floor(0.82, 0.84, 1.08);
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { // frisos em que a bota segura
      b.push().move(s * 0.42, FLOOR + 0.001, -0.66 + k * 0.05).box(0.46, 0.005, 0.012).pop();
    }
  }

  /** Banco do lado `s`: moldura de tubo com a lona esticada, encosto baixo para a mochila apoiar e uma bolsa embaixo. */
  function seat(b, s) {
    const x = s * 0.42, weave = (u, v) => 0.0026 * Math.sin(u * TAU * 4) * Math.sin(v * TAU * 6);
    const loop = (w, z0, z1, k = 0.05) => [
      [x - w + k, z0], [x + w - k, z0], [x + w, z0 + k], [x + w, z1 - k], [x + w - k, z1], [x - w + k, z1], [x - w, z1 - k], [x - w, z0 + k],
    ];
    b.bone('body').paint(PAINT.frame).tube(loop(0.225, -0.17, 0.5).map(([px, z]) => [px, 0.6, z]), 0.0135, { seg: 8, closed: true });
    const back = [[-0.175, 0.6, 0.5], [-0.175, 0.84, 0.545], [-0.14, 0.885, 0.553], [0.14, 0.885, 0.553], [0.175, 0.84, 0.545], [0.175, 0.6, 0.5]];
    b.tube(back.map(p => [x + p[0], p[1], p[2]]), 0.0125, { seg: 8 });
    for (const dx of [-0.2, 0.2]) for (const z of [-0.12, 0.45]) b.strut([x + dx, 0.6, z], [x + dx, FLOOR, z], 0.0105);
    b.paint(PAINT.web)
      .push().move(x, 0.606, 0.165).turnX(-Math.PI / 2)
      .sheet(0.43, 0.65, 16, 24, (u, v) => weave(u, v) - 0.024 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v))
      .pop()
      .push().move(x, 0.745, 0.527).turnX(-10.5 * DEG).turnY(Math.PI)
      .sheet(0.34, 0.27, 14, 12, (u, v) => weave(u, v) - 0.012 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v))
      .pop()
      .paint(PAINT.bag)
      .push().move(x, 0.51, 0.18).box(0.34, 0.115, 0.42, 0.03, 2).pop();
  }

  /** Painel, descanso de braço e o manche que a mão direita empurra para andar e deita para virar. */
  function helm(b) {
    b.bone('body').paint(PAINT.frame).strut([0, FLOOR, -0.65], [0, 0.86, -0.6], 0.021, { seg: 12 });
    b.push().move(0, 0.94, -0.585).turnX(-18 * DEG)
      .paint(PAINT.dark).box(0.37, 0.26, 0.075, 0.014, 2)
      .paint(PAINT.white).push().move(0, 0, 0.0382).decal('painel').plate(0.34, 0.227).decal().pop()
      .paint(PAINT.silver).push().move(0, 0.134, 0.02).box(0.37, 0.008, 0.115, 0.003, 1).pop()
      .pop();
    b.paint(PAINT.frame);
    for (const z of [-0.1, 0.28]) b.strut([0, FLOOR, z], [0, 0.66, z], 0.014);
    b.paint(PAINT.bag).push().move(0, 0.675, 0.16).box(0.085, 0.04, 0.36, 0.016, 2).pop()
      .paint(PAINT.dark).push().move(0, 0.68, STICK[2] + 0.01).box(0.1, 0.055, 0.15, 0.012, 2).pop()
      .bone('stick').push().move(...STICK)
      .cylinder(0.034, 0.016, 0.035, { seg: 14 })
      .paint(PAINT.frame).cylinder(0.0095, 0.0095, 0.16, { seg: 10 })
      .paint(PAINT.grip).push().move(0, GRIP - 0.045, 0).cylinder(0.0165, 0.0165, 0.09, { seg: 12, bevel: 0.004 }).pop()
      .strut([-0.052, 0.163, 0], [0.052, 0.163, 0], 0.0145, { seg: 10 })
      .pop();
  }

  /** Baterias, rádio, faróis, antena e câmera, tudo na frente. */
  function nose(b) {
    b.bone('body');
    for (const s of [-1, 1]) {
      b.paint(PAINT.gold).push().move(s * 0.195, 0.56, -0.985).box(0.35, 0.225, 0.33, 0.022, 2).pop()
        .paint(PAINT.white).push().move(s * 0.195, 0.682, -0.985).box(0.365, 0.022, 0.345, 0.008, 1).pop()
        .paint(PAINT.dark).push().move(s * 0.29, 0.55, -1.535).turnX(-Math.PI / 2).cylinder(0.042, 0.06, 0.07, { seg: 18, bevel: 0.006 })
        .paint(PAINT.lamp).push().move(0, 0.0695, 0).cylinder(0.052, 0.052, 0.003, { seg: 18 }).pop().pop();
    }
    b.paint(PAINT.silver).push().move(0, 0.55, -1.33).box(0.44, 0.205, 0.22, 0.018, 2).pop()
      .paint(PAINT.mirror).push().move(0, 0.6555, -1.33).box(0.39, 0.006, 0.18).pop();
    b.paint(PAINT.frame)
      .strut([DISH[0], RAIL, DISH[2]], DISH, 0.0125)
      .strut([DISH[0], RAIL, DISH[2] + 0.2], [DISH[0], 0.98, DISH[2]], 0.0075)
      .strut([EYE[0], RAIL, EYE[2]], [EYE[0], EYE[1] - 0.05, EYE[2]], 0.012);
    b.bone('dish').push().move(...DISH) // o prato abre para +Y
      .paint(PAINT.dark).sphere(0.03, { seg: 12, rings: 8 })
      .paint(PAINT.mesh);
    const bowl = Array.from({ length: 7 }, (_, i) => [0.3 * i / 6, 0.045 + 0.085 * (i / 6) ** 2]);
    b.lathe(bowl, { seg: 30, crease: 180 }).lathe(bowl.map(([r, y]) => [r, y + 0.004]).reverse(), { seg: 30, crease: 180 }).paint(PAINT.frame);
    for (let k = 0; k < 10; k++) {
      const a = TAU * k / 10;
      b.tube(bowl.map(([r, y]) => [r * Math.cos(a), y - 0.005, r * Math.sin(a)]), 0.0035, { seg: 4 });
    }
    b.push().move(0, 0.13, 0).torus(0.3, 0.005, { seg: 30, sides: 6 }).pop()
      .strut([0, 0.04, 0], [0, 0.24, 0], 0.007)
      .push().move(0, 0.225, 0).cylinder(0.02, 0.028, 0.03, { seg: 12 }).pop()
      .pop();
    b.bone('eye').push().move(...EYE)
      .paint(PAINT.white).box(0.1, 0.105, 0.2, 0.014, 2)
      .paint(PAINT.gold).push().move(0, 0.056, 0.01).box(0.104, 0.008, 0.19).pop()
      .paint(PAINT.dark).push().move(0, 0, -0.098).turnX(-Math.PI / 2).cylinder(0.034, 0.038, 0.055, { seg: 16, bevel: 0.004 })
      .paint(PAINT.lens).push().move(0, 0.0545, 0).cylinder(0.031, 0.031, 0.002, { seg: 16 }).pop().pop()
      .pop();
  }

  /** Bagageiro: a grade, as bolsas de amostras e as ferramentas de cabo comprido. */
  function rack(b) {
    b.bone('body').paint(PAINT.frame);
    const level = (y, z0, z1) => b.tube([[-0.39, y, z0], [0.39, y, z0], [0.39, y, z1], [-0.39, y, z1]], 0.0115, { seg: 8, closed: true });
    level(0.82, 0.8, 1.45);
    level(0.62, 0.8, 1.45);
    for (const x of [-0.39, 0.39]) for (const z of [0.8, 1.45]) b.strut([x, RAIL, z], [x, 0.82, z], 0.0115);
    b.paint(PAINT.bag)
      .push().move(-0.18, 0.605, 1.02).box(0.33, 0.31, 0.3, 0.05, 3).pop()
      .push().move(0.19, 0.57, 1.24).turnY(0.12).box(0.29, 0.24, 0.28, 0.045, 3).pop()
      .paint(PAINT.stripe)
      .push().move(-0.18, 0.605, 1.02).box(0.336, 0.03, 0.306, 0.012, 1).pop()
      .paint(PAINT.gold)
      .push().move(-0.19, 0.53, 1.31).box(0.28, 0.16, 0.2, 0.015, 2).pop();
    const tool = (x, z, top, tip) => b.paint(PAINT.frame).strut([x, 0.47, z], [x + 0.03, top, z + 0.06], 0.009)
      .paint(PAINT.grip).strut([x + 0.024, top - 0.13, z + 0.047], [x + 0.031, top + 0.01, z + 0.062], 0.014)
      .paint(PAINT.frame).push().move(x, 0.47, z);
    tool(0.12, 0.9, 1.16).box(0.09, 0.05, 0.11, 0.01, 1).pop();
    tool(0.22, 0.92, 1.08).cylinder(0.035, 0.02, 0.07, { seg: 10 }).pop();
    tool(0.31, 0.88, 1.22).box(0.07, 0.03, 0.07, 0.008, 1).pop();
    b.paint(PAINT.white).push().move(0, 0.52, 1.5865).decal('placa').plate(0.23, 0.079).decal().pop()
      .paint(PAINT.dark).push().move(0, 0.52, 1.58).box(0.24, 0.088, 0.01, 0.003, 1).pop()
      .paint(PAINT.red);
    for (const x of [-0.42, 0.42]) b.push().move(x, 0.52, 1.575).box(0.07, 0.035, 0.018, 0.006, 1).pop();
  }

  // ---- o corpo em cena ---------------------------------------------------------------------------------------------------
  class RoverBody {
    static get BONES() { return BONES; }
    static get DOOR() { return DOOR; }
    /**
     * Onde fica cada parte de quem dirige, no espaço do jipe.
     * @param {-1|1} side o banco: -1 esquerda, 1 direita @returns {{hip: number[], ankles: number[][]}}
     */
    static seat(side) {
      const [x, y, z] = SEAT.hip, [wide, up, far] = SEAT.ankle;
      return { hip: [side * x, y, z], ankles: [-1, 1].map(foot => [side * x + foot * wide, up, far]) };
    }

    static build() {
      const b = new LUA.MeshBuilder(BONES);
      frame(b);
      for (const [name, sx, sz] of CORNERS) {
        const at = hubOf(sx, sz);
        wheel(b, name, at, sx);
        hub(b, name, at, sx, sz < 0);
        arms(b, name, at, sx, sz);
      }
      seat(b, -1);
      seat(b, 1);
      helm(b);
      nose(b);
      rack(b);
      return b.build();
    }

    constructor() {
      this.rig = new LUA.Rig(BONES);
      this.stick = [0, 0]; // deitado para a direita e para a frente, de -1 a 1
      this.dish = Q.id();
      this.eye = 0;
    }

    /**
     * Passa a física para os ossos.
     * @param {LUA.Rover} rover
     * @param {{order?: object, earth?: number[], watch?: number[]}} o order: os pedais e o volante de quem dirige · earth:
     * direção da Terra, que a antena segue · watch: ponto do mundo que a câmera olha
     */
    update(dt, rover, { order = LUA.Rover.HOLD, earth = [0, 1, 0], watch = null } = {}) {
      const { rig } = this, back = Q.conj(rover.q), local = d => Q.rotate(back, d);
      rover.wheels.forEach((w, i) => {
        const name = CORNERS[i][0];
        rig.move('hub' + name, [0, w.travel, 0]).rot('hub' + name, Q.y(-w.steer)).rot('wheel' + name, Q.x(-w.turn));
      });
      const idle = order === LUA.Rover.HOLD, want = idle ? [0, 0] : [order.steer, order.gas - order.brake];
      this.stick = this.stick.map((v, k) => damp(v, clamp(want[k], -1, 1), 14, dt));
      // de cabeça para baixo o prato não atravessa o jipe: fica como estava
      const sky = local(earth), eye = watch && local(V.sub(watch, rover.point(EYE)));
      if (sky[1] > -0.1) this.dish = Q.slerp(this.dish, Q.between([0, 1, 0], V.norm(sky)), 1 - Math.exp(-2.5 * dt));
      this.eye = damp(this.eye, eye ? clamp(Math.atan2(-eye[0], -eye[2]), -2.2, 2.2) : 0, 3, dt);
      rig.rot('stick', this.tilt()).rot('dish', this.dish).rot('eye', Q.y(this.eye));
      rig.solve(LUA.mat4.trs(rover.p, rover.q));
    }

    tilt() { return Q.mul(Q.x(-this.stick[1] * LEAN), Q.z(-this.stick[0] * LEAN)); }

    /** O meio das palmas [esquerda, direita] de quem dirige do banco `side`: a de fora na alça, a de dentro no manche. */
    grips(side) {
      const [x, y, z] = SEAT.hold, rail = [side * (SEAT.rail[0] + x), SEAT.rail[1] + y, SEAT.rail[2] + z];
      const stick = V.add(STICK, Q.rotate(this.tilt(), [-side * x, GRIP + y, z]));
      return side < 0 ? [rail, stick] : [stick, rail];
    }
  }

  LUA.RoverBody = RoverBody;
})();
