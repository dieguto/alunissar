// PROTOTYPE - NOT FOR PRODUCTION
// A nave de todas as nações, a 14-Bis e as outras: módulo de pouso original, com o jeito dos que foram à Lua. Origem no centro de massa,
// frente em -Z. O estágio de baixo é um octógono de manta dourada com motor, quatro pernas e a garagem do
// robô; o de cima é a cabine facetada, sem nada de aerodinâmico, porque nunca encontra ar.
//
// Pernas: o amortecedor é um tubo que só gira no quadril; o pistão e as barras são peles esticadas entre
// dois ossos (MeshBuilder.span), então acompanham a compressão sem abrir vão.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math;
  const V = LUA.v3;
  const Q = LUA.quat;
  const { TAU, DEG, smooth } = M;

  // ---- medidas ---------------------------------------------------------------------------------------
  const SOLE = -3.25, FOOT_RADIUS = 4.25, PAD = 0.48, PROBE = 1.5;
  // perna que aponta para -Z
  const HIP = [0, -0.2, -2.2];
  const ANKLE = [0, -3.02, -FOOT_RADIUS];
  const RIM = [0, -3.16, -FOOT_RADIUS - 0.44];
  const LEG_YAW = [0, -90, 180, 90].map(a => a * DEG); // 0 frente, 1 direita, 2 trás, 3 esquerda
  const SIDE = 2.1, TOP = -0.1, BOTTOM = -1.75; // octógono: distância até as faces, topo e fundo
  const BAY_YAW = -45 * DEG;
  const BAY = { floor: -1.92, hinge: [0, -1.95, -2.37], tip: [0, -0.72, -2.37], half: 0.5, back: -0.92 };
  const RAMP = 2 * (BAY.tip[1] - BAY.hinge[1]);
  const LADDER = { off: 0.2, half: 0.21, rung: 0.3 };
  const THRUSTERS = [[1.62, 1.28, -1.02], [1.62, 1.28, 1.32], [-1.62, 1.28, 1.32], [-1.62, 1.28, -1.02]];
  const DISH = [1.22, 2.82, 0.4];
  const WALL = 0.05; // espessura da parede em volta da janela

  const turned = (p, yaw) => Q.rotate(Q.y(yaw), p), along = t => V.lerp(HIP, ANKLE, t);
  const slope = V.norm(V.sub(ANKLE, HIP)), above = [0, -slope[2], slope[1]]; // direção da perna e o lado de cima dela
  const rung = t => V.mad(along(t), above, LADDER.off);

  // ---- materiais -------------------------------------------------------------------------------------
  const PAINT = {
    gold: { color: '#d58d2d', metal: 0.95, rough: 0.3, foil: 0.7, team: 1 },
    amber: { color: '#a75c1b', metal: 0.9, rough: 0.34, foil: 0.75, team: 2 },
    copper: { color: '#8c4a20', metal: 0.9, rough: 0.4, foil: 0.6 },
    silver: { color: '#d2cdc2', metal: 0.92, rough: 0.27, foil: 0.34 },
    black: { color: '#17171a', metal: 0.15, rough: 0.5, foil: 0.28 },
    grey: { color: '#7b7b7a', metal: 0.5, rough: 0.46 },
    light: { color: '#a3a097', metal: 0.3, rough: 0.48 },
    white: { color: '#c4c1b7', rough: 0.55 },
    steel: { color: '#b0b0b2', metal: 1, rough: 0.24 },
    dark: { color: '#28282b', metal: 0.4, rough: 0.5 },
    soot: { color: '#14110f', metal: 0.3, rough: 0.75 },
    glass: { color: '#04060a', rough: 0.04 },
    tape: { color: '#b9b2a2', metal: 0.7, rough: 0.35, foil: 0.12 },
    lamp: { color: '#fff1cf', glow: 1 },
    warm: { color: '#ffb45e', glow: 0.35 },
    red: { color: '#ff3a2a', glow: 0.7 },
    green: { color: '#38ff7a', glow: 0.5 },
    amberLight: { color: '#ffab2e', glow: 0.6 },
    cabin: { color: '#4b4d50', rough: 0.8 },
    trim: { color: '#7d7f80', metal: 0.4, rough: 0.5 },
    scale: { color: '#ffd9a0', glow: 0.16 },
    lit: { color: '#ffffff', glow: 0.3 },
  };

  // ---- decalques -------------------------------------------------------------------------------------
  for (const nation of CONFIG.nations) LUA.atlas.add('nave-' + nation.id, 192, 60, (c, w, h) => {
    c.fillStyle = '#1b1c20';
    c.font = `bold ${h * 0.8}px "Arial Narrow", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.letterSpacing = '3px';
    c.fillText(nation.ship, w / 2 + 1.5, h * 0.55, w - 12);
  });
  LUA.atlas.add('painel', 128, 128, (c, w, h) => { // linhas de chapa e rebites sobre fundo transparente
    c.strokeStyle = 'rgba(20,20,24,.75)';
    c.lineWidth = 2;
    for (const [x, y, a, b] of [
      [3, 3, w - 6, h - 6], [3, 3, w * 0.58, h * 0.4], [w * 0.58 + 3, h * 0.4 + 3, w * 0.42 - 6, h * 0.34],
    ]) {
      c.strokeRect(x, y, a, b);
    }
    c.fillStyle = 'rgba(20,20,24,.7)';
    for (let i = 10; i < w; i += 12) for (const [x, y] of [[i, 9], [i, h - 9], [9, i], [w - 9, i]]) {
      c.beginPath();
      c.arc(x, y, 1.6, 0, TAU);
      c.fill();
    }
  });
  LUA.atlas.add('listras', 96, 20, (c, w, h) => {
    c.fillStyle = '#e8b21e';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#17171a';
    for (let x = -h; x < w; x += 20) {
      c.beginPath();
      c.moveTo(x, h);
      c.lineTo(x + h, 0);
      c.lineTo(x + h + 10, 0);
      c.lineTo(x + 10, h);
      c.fill();
    }
  });
  LUA.atlas.add('aviso', 96, 48, (c, w, h) => {
    c.fillStyle = '#c9c5b8';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#a3211b';
    c.fillRect(0, 0, w, 13);
    c.fillStyle = '#fff';
    c.font = 'bold 10px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('CUIDADO', w / 2, 10);
    c.fillStyle = '#1b1c20';
    c.font = '9px Arial, sans-serif';
    c.fillText('BOCAL RCS', w / 2, 26);
    c.fillText('PERIGO DE JATO', w / 2, 39);
  });
  LUA.atlas.add('cabine', 96, 96, (c, w, h) => { // o que se vê pela escotilha aberta: painel com luzinhas
    c.fillStyle = '#0d0e12';
    c.fillRect(0, 0, w, h);
    const rng = new M.Rng(7);
    for (let i = 0; i < 54; i++) {
      c.fillStyle = rng.pick(['#ffbf5a', '#7fffa8', '#ff6a50', '#9fd0ff']);
      c.globalAlpha = rng.range(0.4, 1);
      c.fillRect(8 + rng.int(0, 9) * 8, 14 + rng.int(0, 5) * 9, 4, 2.5);
    }
    c.globalAlpha = 1;
    c.strokeStyle = '#33363f';
    c.strokeRect(5, 9, w - 10, 60);
  });

  // ---- ossos -----------------------------------------------------------------------------------------
  const BONES = [
    { name: 'body', at: [0, 0, 0] },
    ...LEG_YAW.flatMap((yaw, k) => [
      { name: 'leg' + k, parent: 'body', at: turned(HIP, yaw) },
      { name: 'foot' + k, parent: 'body', at: turned(ANKLE, yaw) },
    ]),
    ...[1, 2, 3].map(k => ({ name: 'probe' + k, parent: 'foot' + k, at: turned(RIM, LEG_YAW[k]) })),
    { name: 'hatch', parent: 'body', at: [0.42, 0.5, -1.53] },
    { name: 'bay', parent: 'body', at: turned(BAY.hinge, BAY_YAW) },
    { name: 'ramp', parent: 'bay', at: turned(BAY.tip, BAY_YAW) },
    { name: 'dish', parent: 'body', at: DISH },
  ];

  // ---- peças -----------------------------------------------------------------------------------------
  /** Desenha em uma face da nave: +Z sai da parede, +X é a direita de quem olha de fora. */
  function face(b, yaw, y, out, draw) {
    b.push().turnY(yaw + Math.PI).move(0, y, out);
    draw(b);
    return b.pop();
  }

  /** Manta costurada: folha com barrigas sorteadas, presa nas bordas por fita. */
  function blanket(b, rng, w, h, paint, puff = 0.035) {
    const a = Array.from({ length: 7 }, () => [
      rng.range(0.1, 0.9), rng.range(0.1, 0.9), rng.range(4, 9), rng.range(-0.5, 1),
    ]);
    const f = (u, v) => {
      const edge = Math.min(1, 7 * Math.min(u, 1 - u, v, 1 - v));
      let s = 0.4;
      for (const [x, y, k, g] of a) s += g * Math.exp(-((u - x) ** 2 + (v - y) ** 2) * k * k * 0.6);
      return puff * s * Math.max(0, edge);
    };
    b.paint(paint).sheet(w, h, 14, 12, f).paint(PAINT.tape);
    for (const [x, y, sx, sy] of [
      [0, h / 2, w, 0.045], [0, -h / 2, w, 0.045], [w / 2, 0, 0.045, h], [-w / 2, 0, 0.045, h],
    ]) {
      b.push().move(x, y, 0.004).box(sx, sy, 0.016).pop();
    }
  }

  /** Fileira de parafusos de a até b, na superfície virada para +Z. */
  function bolts(b, a, c, n, r = 0.016) {
    for (let i = 0; i < n; i++) {
      const p = V.lerp(a, c, n > 1 ? i / (n - 1) : 0);
      b.push().move(...p).turnX(Math.PI / 2).cylinder(r, r * 0.7, r * 0.8, { seg: 6 }).pop();
    }
  }

  function descentStage(b, rng) {
    b.bone('body');
    const wide = 2 * SIDE * Math.tan(22.5 * DEG);
    const mid = (TOP + BOTTOM) / 2;
    const tall = TOP - BOTTOM;
    const corner = k => {
      const a = (22.5 + 45 * k) * DEG, r = SIDE / Math.cos(22.5 * DEG);
      return [r * Math.cos(a), r * Math.sin(a)];
    };
    b.paint(PAINT.grey)
      .decal('painel')
      .prism(Array.from({ length: 8 }, (_, k) => corner(k)), TOP, TOP + 0.05, 0.015)
      .decal();
    b.paint(PAINT.soot).prism(Array.from({ length: 8 }, (_, k) => corner(k).map(x => x * 0.93)), TOP - 0.05, TOP);
    // fundo em gomos, para não tampar a garagem
    b.paint(PAINT.black);
    for (let k = 0; k < 8; k++) {
      if (k === 6) continue;
      const [p, q] = [corner(k), corner(k + 1)], n = 0.36;
      b.quad([p[0] * n, BOTTOM, p[1] * n], [p[0], BOTTOM, p[1]], [q[0], BOTTOM, q[1]], [q[0] * n, BOTTOM, q[1] * n]);
    }

    const skins = {
      0: PAINT.black,
      45: PAINT.gold,
      90: PAINT.amber,
      135: PAINT.gold,
      180: PAINT.black,
      225: PAINT.amber,
      270: PAINT.amber,
    };
    for (const [deg, skin] of Object.entries(skins)) face(b, deg * DEG, mid, SIDE, () => {
      b.paint(PAINT.dark).push().move(0, 0, -0.05).box(wide, tall, 0.06).pop();
      if (deg % 90) {
        blanket(b, rng, wide - 0.03, tall - 0.03, skin, 0.05);
      } else {
        b.push().move(0, 0.42, 0);
        blanket(b, rng, wide - 0.03, 0.78, skin, 0.03);
        b.pop().push().move(0, -0.41, 0);
        blanket(b, rng, wide - 0.03, 0.8, deg === '0' || deg === '180' ? PAINT.gold : PAINT.copper, 0.045);
        b.pop();
      }
    });
    // arestas do octógono, com parafusos
    for (let k = 0; k < 8; k++) {
      const [x, z] = corner(k);
      b.push()
        .move(x, mid, z)
        .turnY(-Math.atan2(z, x) + Math.PI / 2)
        .paint(PAINT.light)
        .box(0.1, tall + 0.02, 0.06, 0.015, 1)
        .paint(PAINT.steel);
      bolts(b, [0, -0.72, 0.03], [0, 0.72, 0.03], 7, 0.014);
      b.pop();
    }
    // nome e bandeira no quadrante da frente à esquerda; tanques e caixas nos outros
    face(b, 45 * DEG, mid, SIDE + 0.075, () => {
      b.paint(PAINT.light)
        .box(1.24, 0.86, 0.05, 0.015, 1)
        .push()
        .move(0, 0.2, 0.027)
        .decal('brasil')
        .plate(0.5, 0.35)
        .pop()
        .push()
        .move(0, -0.2, 0.027)
        .decal('nave-brasil')
        .plate(0.96, 0.3)
        .pop()
        .decal()
        .paint(PAINT.steel);
      for (const y of [-0.38, 0.38]) bolts(b, [-0.57, y, 0.025], [0.57, y, 0.025], 8, 0.012);
    });
    face(b, 135 * DEG, mid - 0.1, SIDE + 0.04, () => {
      b.paint(PAINT.silver)
        .push()
        .move(-0.3, 0, 0.1)
        .sphere(0.33, { seg: 18, rings: 10 })
        .pop()
        .paint(PAINT.light)
        .push()
        .move(0.42, 0.12, 0.1)
        .box(0.44, 0.62, 0.2, 0.03)
        .pop()
        .paint(PAINT.steel)
        .tube([[-0.3, 0.33, 0.12], [-0.3, 0.5, 0.14], [0.1, 0.56, 0.14], [0.42, 0.44, 0.14]], 0.02)
        .tube([[-0.05, -0.2, 0.16], [0.18, -0.34, 0.16], [0.42, -0.2, 0.16]], 0.016);
    });
    face(b, 225 * DEG, mid + 0.05, SIDE + 0.03, () => {
      b.paint(PAINT.grey)
        .decal('painel')
        .push()
        .move(-0.26, 0.05, 0.09)
        .box(0.7, 0.72, 0.18, 0.025)
        .pop()
        .decal('aviso')
        .push()
        .move(0.44, 0.3, 0.05)
        .plate(0.36, 0.18)
        .pop()
        .decal()
        .paint(PAINT.steel)
        .push()
        .move(0.44, -0.18, 0.02)
        .turnX(Math.PI / 2)
        .cylinder(0.16, 0.16, 0.1, { bevel: 0.02 })
        .pop();
    });

    // motor: sino aberto para baixo, com o lado de dentro
    b.paint(PAINT.dark).push().move(0, BOTTOM - 0.1, 0).cylinder(0.62, 0.7, 0.12, { seg: 32 }).pop();
    b.paint({ ...PAINT.copper, color: '#4a3a33', foil: 0, rough: 0.42 }).lathe(
      [[0.72, -2.62], [0.735, -2.6], [0.66, -2.4], [0.53, -2.15], [0.36, -1.92], [0.24, -1.76]],
      { seg: 40 }
    );
    b.paint(PAINT.soot).lathe(
      [[0.02, -1.8], [0.2, -1.8], [0.33, -1.94], [0.5, -2.17], [0.63, -2.41], [0.72, -2.62]],
      { seg: 40 }
    );
    b.paint(PAINT.steel)
      .push()
      .move(0, -2.32, 0)
      .torus(0.625, 0.018, { seg: 40, sides: 6 })
      .pop()
      .push()
      .move(0, -2.02, 0)
      .torus(0.445, 0.018, { seg: 40, sides: 6 })
      .pop();
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) * TAU / 4;
      b.strut([0.5 * Math.cos(a), -1.74, 0.5 * Math.sin(a)], [0.42 * Math.cos(a), -2.02, 0.42 * Math.sin(a)], 0.022);
    }
    // faróis de pouso
    for (const s of [-1, 1]) {
      b.push()
        .move(0.62 * s, BOTTOM - 0.06, -1.78)
        .turnX(-0.5)
        .paint(PAINT.dark)
        .cylinder(0.12, 0.09, 0.14, { seg: 16 })
        .paint(PAINT.lamp)
        .push()
        .move(0, -0.004, 0)
        .turnX(Math.PI)
        .cylinder(0.1, 0.1, 0.006, { seg: 16 })
        .pop()
        .pop();
    }
  }

  /** Garagem do robô: caixa aberta no quadrante da frente à direita, porta que vira rampa de dois lances. */
  function garage(b, rng) {
    const { floor, half, back, hinge, tip } = BAY;
    const front = hinge[2] + 0.03;
    const deep = back - front;
    const z = (front + back) / 2;
    const wide = 2 * SIDE * Math.tan(22.5 * DEG);
    b.bone('body').push().turnY(BAY_YAW);
    b.paint(PAINT.light);
    for (const s of [-1, 1]) {
      b.push()
        .move(s * (half + 0.04), (floor + tip[1]) / 2, z)
        .box(0.07, tip[1] - floor + 0.12, deep, 0.015, 1)
        .pop();
    }
    b.push()
      .move(0, floor - 0.03, z)
      .box(2 * half + 0.15, 0.06, deep, 0.012, 1)
      .pop()
      .push()
      .move(0, tip[1] + 0.05, z)
      .box(2 * half + 0.15, 0.07, deep, 0.012, 1)
      .pop();
    b.paint(PAINT.dark).push().move(0, (floor + tip[1]) / 2, back).box(2 * half + 0.1, tip[1] - floor, 0.05).pop();
    for (const s of [-1, 1]) {
      b.push().move(s * half, (floor + tip[1]) / 2, z).turnY(-s * Math.PI / 2);
      blanket(b, rng, deep - 0.06, tip[1] - floor - 0.05, PAINT.gold, 0.02);
      b.pop();
    }
    b.paint(PAINT.steel);
    for (let i = 0; i < 9; i++) {
      b.push().move(0, floor + 0.008, front + 0.1 + i * 0.155).box(2 * half - 0.06, 0.016, 0.03).pop();
    }
    b.paint(PAINT.warm)
      .push()
      .move(0, tip[1] - 0.004, front + 0.2)
      .box(0.62, 0.02, 0.06)
      .pop()
      .push()
      .move(0, tip[1] - 0.004, back - 0.35)
      .box(0.62, 0.02, 0.06)
      .pop();
    // moldura que fecha a face do octógono em volta da caixa
    b.paint(PAINT.gold);
    const side = (wide / 2 - half - 0.075) / 2;
    for (const s of [-1, 1]) {
      b.push().move(s * (half + 0.075 + side), (TOP + BOTTOM) / 2, -SIDE).turnY(Math.PI);
      blanket(b, rng, side * 2, TOP - BOTTOM, PAINT.gold, 0.02);
      b.pop();
      b.paint(PAINT.black).quad(
        [s * (half + 0.07), BOTTOM, -0.9],
        [s * (half + 0.07), BOTTOM, -SIDE],
        [s * wide / 2, BOTTOM, -SIDE],
        [s * 0.36 * wide / 2, BOTTOM, -0.9]
      );
    }
    b.push().move(0, (TOP + tip[1] + 0.09) / 2, -SIDE).turnY(Math.PI);
    blanket(b, rng, 2 * half + 0.15, TOP - tip[1] - 0.09, PAINT.amber, 0.03);
    b.pop();
    b.paint(PAINT.light)
      .push()
      .move(0, tip[1] + 0.05, front - 0.02)
      .box(2 * half + 0.17, 0.09, 0.05, 0.012, 1)
      .pop()
      .decal('listras')
      .push()
      .move(0, tip[1] + 0.05, front - 0.047)
      .turnY(Math.PI)
      .plate(0.9, 0.07)
      .pop()
      .decal();

    /** Um lance da rampa em pé, com a dobradiça embaixo. */
    const flight = (y0, zAt, thick) => {
      const tall = tip[1] - hinge[1], at = (y0 === undefined ? hinge[1] : y0) + tall / 2;
      b.paint(PAINT.light)
        .decal('painel')
        .push()
        .move(0, at, zAt)
        .box(2 * half - 0.02, tall - 0.02, thick, 0.008, 1)
        .pop()
        .decal()
        .paint(PAINT.dark);
      for (let i = 0; i < 6; i++) {
        for (const s of [-1, 1]) {
          b.push()
            .move(0, hinge[1] + 0.12 + i * 0.2, zAt + s * (thick / 2 + 0.007))
            .box(2 * half - 0.16, 0.035, 0.016)
            .pop();
        }
      }
    };
    b.bone('bay');
    flight(undefined, hinge[2], 0.035);
    b.push().move(0, -1.34, hinge[2] - 0.03).turnY(Math.PI).decal('listras').plate(0.86, 0.16).pop().decal();
    b.paint(PAINT.steel)
      .push()
      .move(-half, hinge[1], hinge[2])
      .turnZ(-Math.PI / 2)
      .cylinder(0.022, 0.022, 2 * half, { seg: 10 })
      .pop();
    b.bone('ramp');
    flight(undefined, hinge[2] + 0.045, 0.03);
    b.pop();
  }

  function legs(b) {
    LEG_YAW.forEach((yaw, k) => {
      const leg = 'leg' + k;
      const foot = 'foot' + k;
      const at = p => turned(p, yaw);
      const knee = along(0.6);
      const top = along(0.3);
      b.paint(k % 2 ? PAINT.gold : PAINT.black)
        .bone(leg)
        .tube([at(HIP), at(along(0.05)), at(along(0.33))], 0.125, { seg: 16 });
      b.paint(PAINT.light).tube([at(along(0.32)), at(along(0.66))], 0.105, { seg: 16 }).paint(PAINT.steel);
      for (const t of [0.33, 0.6, 0.655]) b.tube([at(along(t - 0.012)), at(along(t + 0.012))], 0.125, { seg: 16 });
      b.span(leg, foot, at(HIP), at(ANKLE)).tube([at(along(0.5)), at(ANKLE)], 0.074, { seg: 14 });
      b.paint(PAINT.light);
      for (const s of [-1, 1]) {
        const low = at([0.83 * s, -1.66, -2.1]), high = at([0.83 * s, -0.24, -2.1]);
        b.span('body', leg, low, at(knee))
          .tube([low, V.lerp(low, at(knee), 0.5), at(knee)], 0.052, { seg: 10 })
          .span('body', leg, high, at(top))
          .strut(high, at(top), 0.036);
        b.bone('body')
          .push()
          .move(...low)
          .sphere(0.085, { seg: 12, rings: 8 })
          .pop()
          .push()
          .move(...high)
          .sphere(0.065, { seg: 12, rings: 8 })
          .pop();
      }
      b.bone(leg).push().move(...at(knee)).sphere(0.15, { seg: 16, rings: 10 }).pop();
      // sapata em prato, com junta de bola
      b.bone(foot).push().turnY(yaw).move(0, 0, -FOOT_RADIUS);
      b.paint(PAINT.steel)
        .push()
        .move(0, ANKLE[1], 0)
        .sphere(0.105, { seg: 16, rings: 10 })
        .pop()
        .paint(PAINT.light)
        .push()
        .move(0, SOLE + 0.04, 0)
        .cylinder(0.2, 0.09, 0.17, { seg: 18 })
        .pop();
      b.paint(k % 2 ? PAINT.amber : PAINT.gold).lathe(
        [
          [0, SOLE], [0.3, SOLE], [0.43, SOLE + 0.05], [PAD, SOLE + 0.15], [PAD - 0.012, SOLE + 0.165],
          [0.41, SOLE + 0.09], [0.28, SOLE + 0.05], [0, SOLE + 0.05],
        ],
        { seg: 32, crease: 60 }
      );
      b.pop();
      if (k) {
        b.bone('probe' + k)
          .paint(PAINT.steel)
          .strut(at(RIM), at(V.add(RIM, [0, SOLE - PROBE - RIM[1], 0])), 0.011, { seg: 6 })
          .push()
          .move(...at(V.add(RIM, [0, SOLE - PROBE - RIM[1] + 0.02, 0])))
          .sphere(0.03, { seg: 8, rings: 6 })
          .pop();
      }
    });
    // escada presa ao amortecedor da frente
    b.bone('leg0').paint(PAINT.steel);
    for (const s of [-1, 1]) {
      const side = p => [p[0] + LADDER.half * s, p[1], p[2]];
      b.tube([side(rung(0.02)), side(rung(0.94))], 0.021, { seg: 8 });
      for (const t of [0.12, 0.45]) b.strut(side(rung(t)), V.add(along(t), [0.06 * s, 0, 0]), 0.014, { seg: 6 });
    }
    for (let y = -0.28; y > -2.8; y -= LADDER.rung) {
      const p = rung((y - rung(0)[1]) / (rung(1)[1] - rung(0)[1]));
      b.strut([-LADDER.half, p[1], p[2]], [LADDER.half, p[1], p[2]], 0.017, { seg: 8 });
    }
  }

  function porch(b) {
    b.bone('body')
      .paint(PAINT.light)
      .push()
      .move(0, -0.075, -2.03)
      .box(1.12, 0.05, 1.02, 0.015, 1)
      .pop()
      .paint(PAINT.dark);
    for (let i = 0; i < 8; i++) b.push().move(0, -0.045, -2.46 + i * 0.12).box(1, 0.014, 0.035).pop();
    b.paint(PAINT.steel);
    for (const s of [-1, 1]) {
      const x = 0.56 * s;
      const rail = [[-0.06, -1.62], [0.62, -1.62], [0.74, -1.72], [0.74, -2.34], [0.62, -2.47], [-0.06, -2.5]];
      b.tube(rail.map(([y, z]) => [x, y, z]), 0.02, { seg: 8 });
      b.strut([x, 0.36, -1.62], [x, 0.36, -2.48], 0.013, { seg: 6 });
      b.strut([0.5 * s, -0.09, -2.45], [0.42 * s, -0.75, -SIDE], 0.022);
      // luz da escotilha
      b.paint(PAINT.dark)
        .push()
        .move(0.5 * s, 1.06, -1.56)
        .turnX(-0.9)
        .cylinder(0.06, 0.05, 0.09, { seg: 12 })
        .paint(PAINT.lamp)
        .turnX(Math.PI)
        .cylinder(0.05, 0.05, 0.004, { seg: 12 })
        .pop()
        .paint(PAINT.steel);
    }
  }

  /**
   * Janela triangular de um lado do rosto.
   * @param {number} s -1 esquerda, 1 direita
   * @returns {{pane: number[][], out: number[], edge: number[][], on: Function}} faceta, normal para fora, cantos
   *   do vidro (alto dentro, alto fora, baixo dentro) e on(u, v, k), que acha um ponto da faceta a k metros dela
   */
  function windowAt(s) {
    const pane = [[0.27 * s, 2.04, -1.62], [1.1 * s, 1.9, -1.36], [1.22 * s, 1.06, -1.16], [0.27 * s, 1.04, -1.44]];
    const out = V.norm(V.mul(V.cross(V.sub(pane[1], pane[0]), V.sub(pane[3], pane[0])), s));
    const on = (u, v, k) => V.mad(V.lerp(V.lerp(pane[0], pane[1], u), V.lerp(pane[3], pane[2], u), v), out, k);
    return { pane, out, on, edge: [on(0.1, 0.12, 0.012), on(0.86, 0.12, 0.012), on(0.16, 0.84, 0.012)] };
  }

  /** Por dentro, na janela do piloto: parede escura com o vão, painel aceso e a escala de pouso riscada no vidro. */
  function cockpit(b) {
    const { out, on, edge } = windowAt(-1);
    const inside = p => V.mad(p, out, -WALL), hole = edge.map(inside);
    const middle = V.mul(V.add(V.add(hole[0], hole[1]), hole[2]), 1 / 3);
    const far = hole.map(p => V.mad(middle, V.sub(p, middle), 7));
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      b.paint(PAINT.cabin).quad(hole[i], far[i], far[j], hole[j]);
      b.paint(PAINT.dark).quad(edge[i], hole[i], hole[j], edge[j]);
      b.paint(PAINT.trim).strut(hole[i], hole[j], 0.011);
    }
    // escala de pouso: com a cabeça parada, o traço mostra onde a nave vai tocar o chão
    b.paint(PAINT.scale).strut(on(0.36, 0.14, 0), on(0.36, 0.62, 0), 0.0011, { seg: 4 });
    for (let i = 0; i < 9; i++) {
      const v = 0.18 + i * 0.05, wide = i % 2 ? 0.012 : 0.026;
      b.strut(on(0.36 - wide, v, 0), on(0.36 + wide, v, 0), 0.0011, { seg: 4 });
    }
    // painel do meio da cabine, à direita de quem pilota
    const side = V.norm(V.sub(hole[0], hole[1])), up = V.cross(side, out);
    const panel = Q.mul(Q.basis(side, up, V.mul(out, -1)), Q.y(-0.35));
    b.push().move(...V.add(V.mad(V.lerp(hole[0], hole[2], 0.45), side, 0.3), V.mul(out, -0.06))).turn(panel);
    b.paint(PAINT.dark).box(0.46, 0.62, 0.05, 0.012, 2).move(0, 0, 0.027);
    b.paint(PAINT.lit).decal('cabine').plate(0.42, 0.58).decal().pop();
  }

  function cabin(b, rng) {
    b.bone('body').paint(PAINT.soot).prism([[-1.1, -1.1], [1.1, -1.1], [1.1, 1.3], [-1.1, 1.3]], TOP + 0.04, 0.1);
    const hull = [
      [-0.95, 0.08], [0.95, 0.08], [1.28, 0.5], [1.28, 1.5], [0.86, 2.12], [-0.86, 2.12], [-1.28, 1.5], [-1.28, 0.5],
    ];
    b.paint(PAINT.silver).decal('painel').extrude(hull, -1.24, 0.75, 0.03).decal();
    // chapas parafusadas nas laterais da cabine
    for (const s of [-1, 1]) {
      for (const [y, zc, h, d, paint] of [[1, -0.78, 0.9, 0.72, PAINT.light], [1, 0.42, 0.9, 0.56, PAINT.black]]) {
        b.push()
          .move(1.29 * s, y, zc)
          .turnY(s * Math.PI / 2)
          .paint(paint)
          .decal('painel')
          .box(d, h, 0.03, 0.01, 1)
          .decal()
          .paint(PAINT.steel);
        bolts(b, [-d / 2 + 0.05, h / 2 - 0.05, 0.015], [d / 2 - 0.05, h / 2 - 0.05, 0.015], 6, 0.01);
        bolts(b, [-d / 2 + 0.05, -h / 2 + 0.05, 0.015], [d / 2 - 0.05, -h / 2 + 0.05, 0.015], 6, 0.01);
        b.pop();
      }
    }

    // rosto: quatro peças em volta da escotilha, nariz e duas facetas com janelas
    b.paint(PAINT.light);
    for (const s of [-1, 1]) b.push().move(0.56 * s, 0.53, -1.36).box(0.26, 0.98, 0.3, 0.02, 1).pop();
    b.push().move(0, 0.99, -1.36).box(1.38, 0.1, 0.3, 0.02, 1).pop();
    b.decal('cabine')
      .push()
      .move(0, 0.5, -1.245)
      .turnY(Math.PI)
      .plate(0.86, 0.86)
      .pop()
      .decal()
      .paint(PAINT.warm)
      .push()
      .move(0, 0.925, -1.34)
      .box(0.5, 0.02, 0.05)
      .pop();
    b.paint(PAINT.grey).block(
      [[-0.27, 1.04, -1.5], [-0.27, 2.06, -1.63], [0.27, 2.06, -1.63], [0.27, 1.04, -1.5]],
      [[-0.27, 1.04, -1.1], [-0.27, 2.06, -1.1], [0.27, 2.06, -1.1], [0.27, 1.04, -1.1]]
    );
    for (const s of [-1, 1]) {
      const { pane, out, edge } = windowAt(s);
      const behind = pane.map(p => [p[0], p[1], -1.0]);
      b.paint(PAINT.light);
      if (s > 0) {
        b.block(pane, behind);
      } else {
        b.block([pane[1], pane[0], pane[3], pane[2]], [behind[1], behind[0], behind[3], behind[2]]);
      }
      // vidro escuro: só reflete
      b.paint(PAINT.glass);
      const ids = (s > 0 ? edge : [edge[1], edge[0], edge[2]]).map(p => b.vert(p, out));
      b.tri(...ids);
      b.paint(PAINT.dark);
      for (let i = 0; i < 3; i++) b.strut(edge[i], edge[(i + 1) % 3], 0.028);
    }
    b.bone('hatch')
      .paint(PAINT.white)
      .decal('painel')
      .push()
      .move(0, 0.5, -1.53)
      .box(0.84, 0.86, 0.05, 0.02)
      .pop()
      .decal()
      .paint(PAINT.steel)
      .push()
      .move(-0.27, 0.5, -1.565)
      .turnX(-Math.PI / 2)
      .torus(0.085, 0.014, { seg: 18, sides: 6 })
      .pop()
      .bone('body');

    // traseira: caixa de equipamentos com radiador de aletas
    b.paint(PAINT.dark).push().move(0, 1.03, 1.12).box(2, 1.45, 0.74, 0.04).pop();
    for (const s of [-1, 1]) {
      b.push().move(1.0 * s, 1.03, 1.12).turnY(s * Math.PI / 2);
      blanket(b, rng, 0.68, 1.36, PAINT.amber, 0.03);
      b.pop();
    }
    b.paint(PAINT.white);
    for (let i = 0; i < 12; i++) b.push().move(-0.66 + i * 0.12, 1.36, 1.53).box(0.02, 0.6, 0.09).pop();
    face(b, Math.PI, 0.7, 1.5, () => {
      b.paint(PAINT.light)
        .box(1.5, 0.5, 0.05, 0.015, 1)
        .push()
        .move(-0.42, 0, 0.027)
        .decal('brasil')
        .plate(0.42, 0.295)
        .pop()
        .push()
        .move(0.26, 0, 0.027)
        .decal('nave-brasil')
        .plate(0.8, 0.25)
        .pop()
        .decal()
        .paint(PAINT.steel);
      bolts(b, [-0.7, 0.21, 0.025], [0.7, 0.21, 0.025], 10, 0.01);
      bolts(b, [-0.7, -0.21, 0.025], [0.7, -0.21, 0.025], 10, 0.01);
    });

    // tanques laterais: tamanhos diferentes, porque os dois propelentes têm densidades diferentes
    const drum = (x0, x1, r, paint, cap) => {
      b.push().move(x0, 0.86, -0.1).turnZ(-Math.PI / 2 * Math.sign(x1)).turnY(22.5 * DEG);
      const l = Math.abs(x1 - x0);
      b.paint(paint)
        .lathe([[r, 0], [r, l * 0.62], [r * 0.72, l], [0, l]], { seg: 8, crease: 10 })
        .paint(PAINT.tape)
        .push()
        .move(0, l * 0.6, 0)
        .turnY(0)
        .lathe([[r + 0.012, -0.03], [r + 0.012, 0.03]], { seg: 8, crease: 10 })
        .pop()
        .paint(cap)
        .push()
        .move(0, l, 0)
        .cylinder(r * 0.34, r * 0.3, 0.07, { seg: 16, bevel: 0.012 })
        .pop();
      b.pop();
    };
    drum(-1.22, -2.02, 0.82, PAINT.silver, PAINT.dark);
    drum(1.22, 1.7, 0.64, PAINT.gold, PAINT.light);

    // convés e túnel de acoplagem
    b.paint(PAINT.light).decal('painel').push().move(0, 2.15, -0.22).box(1.62, 0.07, 1.86, 0.02, 1).pop().decal();
    b.push()
      .move(0, 2.18, 0)
      .paint(PAINT.grey)
      .cylinder(0.46, 0.44, 0.34, { seg: 32 })
      .paint(PAINT.steel)
      .push()
      .move(0, 0.34, 0)
      .torus(0.42, 0.045, { seg: 36, sides: 10 })
      .pop()
      .paint(PAINT.dark)
      .push()
      .move(0, 0.3, 0)
      .cylinder(0.36, 0.3, 0.05, { seg: 28 })
      .pop()
      .pop();
    b.paint(PAINT.steel)
      .tube([[0.62, 2.18, -0.9], [0.62, 2.34, -0.9], [0.62, 2.34, -0.3], [0.62, 2.18, -0.3]], 0.016, { seg: 8 })
      .tube([[-0.62, 2.18, 0.1], [-0.62, 2.34, 0.1], [-0.62, 2.34, 0.6], [-0.62, 2.18, 0.6]], 0.016, { seg: 8 });
  }

  function thrusters(b) {
    for (const p of THRUSTERS) {
      const [x, y, z] = p, sx = Math.sign(x), sz = Math.sign(z);
      b.bone('body').paint(PAINT.grey);
      for (const [dy, dz] of [[-0.12, 0], [0.16, -0.16 * sz], [0.02, -0.3 * sz]]) {
        b.strut([x - 0.06 * sx, y + dy * 0.4, z], [1.12 * sx, y + dy * 2, z + dz * 1.6], 0.024);
      }
      // defletor que protege a nave do jato de baixo
      b.paint(PAINT.light)
        .push()
        .move(...p)
        .box(0.2, 0.24, 0.2, 0.03)
        .pop()
        .paint(PAINT.dark)
        .push()
        .move(x, y - 0.4, z)
        .turnZ(sx * 0.35)
        .box(0.34, 0.02, 0.34)
        .pop();
      for (const d of nozzlesOf(p)) {
        b.push()
          .move(...V.mad(p, d, 0.09))
          .turn(Q.between([0, 1, 0], d))
          .paint(PAINT.dark)
          .lathe([[0.03, 0], [0.045, 0.05], [0.075, 0.19]], { seg: 14 })
          .paint(PAINT.soot)
          .lathe([[0.07, 0.19], [0.04, 0.05], [0, 0.04]], { seg: 14 })
          .pop();
      }
    }
  }

  const nozzlesOf = ([x, , z]) => [[0, 1, 0], [0, -1, 0], [Math.sign(x), 0, 0], [0, 0, Math.sign(z)]];

  function antennas(b) {
    b.bone('body')
      .paint(PAINT.steel)
      .tube([[0.84, 2.12, 0.4], [1.0, 2.4, 0.4], [DISH[0], DISH[1] - 0.06, DISH[2]]], 0.026)
      .strut([0.84, 2.12, 0.62], [1.06, 2.48, 0.4], 0.016)
      .push()
      .move(DISH[0], DISH[1] - 0.05, DISH[2])
      .sphere(0.055, { seg: 12, rings: 8 })
      .pop();
    const bowl = r => 0.42 * r * r, rim = 0.4; // parábola virada para -Z
    b.bone('dish')
      .push()
      .move(...DISH)
      .turnX(-Math.PI / 2)
      .move(0, 0.05, 0)
      .paint(PAINT.white)
      .lathe([0, 0.25, 0.5, 0.75, 1].map(t => [rim * t, bowl(rim * t) * 1.6 - 0.012]).reverse(), { seg: 28 })
      .lathe([0, 0.25, 0.5, 0.75, 1].map(t => [rim * t, bowl(rim * t) * 1.6]), { seg: 28 });
    b.paint(PAINT.steel).push().move(0, bowl(rim) * 1.6, 0).torus(rim, 0.01, { seg: 28, sides: 6 }).pop();
    for (let k = 0; k < 3; k++) {
      const a = k * TAU / 3;
      b.strut([rim * 0.8 * Math.cos(a), 0.07, rim * 0.8 * Math.sin(a)], [0, 0.3, 0], 0.007, { seg: 5 });
    }
    b.push().move(0, 0.27, 0).cylinder(0.03, 0.045, 0.07, { seg: 12 }).pop().pop();
    // radar de aproximação, chicotes e luzes de posição
    b.bone('body')
      .paint(PAINT.dark)
      .push()
      .move(0, 2.24, -1.32)
      .box(0.16, 0.2, 0.16, 0.02)
      .pop()
      .paint(PAINT.light)
      .push()
      .move(0, 2.4, -1.44)
      .turnX(-1.25)
      .lathe([[0.2, 0.05], [0.12, 0.018], [0, 0]].map(([r, y]) => [r, y - 0.012]), { seg: 22 })
      .lathe([[0, 0], [0.12, 0.018], [0.2, 0.05]], { seg: 22 })
      .pop();
    b.paint(PAINT.steel)
      .tube([[-0.92, 2.1, -0.7], [-1.06, 2.7, -0.78], [-1.14, 3.35, -0.84]], t => 0.014 - 0.009 * t, { seg: 6 })
      .tube([[-0.92, 2.1, 0.55], [-1.05, 2.6, 0.66], [-1.12, 3.1, 0.76]], t => 0.014 - 0.009 * t, { seg: 6 });
    for (const [p, paint] of [
      [[-2.06, 1.62, -0.1], PAINT.red],
      [[1.76, 1.44, -0.1], PAINT.green],
      [[0, 1.86, 1.52], PAINT.lamp],
      [[0.3, 2.2, -1.12], PAINT.amberLight],
    ]) {
      b.paint(PAINT.dark)
        .push()
        .move(...p)
        .box(0.09, 0.05, 0.09, 0.01, 1)
        .paint(paint)
        .move(0, 0.025, 0)
        .sphere(0.036, { seg: 12, rings: 6, low: 0 })
        .pop();
    }
  }

  // ---- o que o resto do jogo usa ------------------------------------------------------------------------
  const legPoints = (yaw, list) => list.map(([t, r]) => ({ at: turned(along(t), yaw), r }));
  const ANCHORS = {
    pads: LEG_YAW.map(yaw => turned([0, SOLE, -FOOT_RADIUS], yaw)), padRadius: PAD, probe: PROBE,
    nozzle: { at: [0, -2.62, 0], radius: 0.72 },
    rcs: THRUSTERS.flatMap(p => nozzlesOf(p).map(dir => ({ at: V.mad(p, dir, 0.28), dir }))),
    porch: [0, -0.04, -2.1], hatch: { at: [0, 0.5, -1.53], size: 0.84 },
    /** Linha dos pés: do patamar à escada, dela ao último degrau e dali ao chão. */
    climb: [[0, -0.04, -2.12], rung(0.03), rung(0.93), [0, SOLE, -FOOT_RADIUS - 0.85]],
    bay: {
      hinge: turned(BAY.hinge, BAY_YAW),
      out: turned([0, 0, -1], BAY_YAW),
      length: RAMP,
      half: BAY.half,
      floor: turned([0, BAY.floor, (BAY.hinge[2] + BAY.back) / 2], BAY_YAW),
      yaw: BAY_YAW,
    },
    lamp: { at: [0, BOTTOM - 0.1, -1.85], dir: V.norm([0, -0.86, -0.5]) },
    pilot: { eye: windowAt(-1).on(0.42, 0.36, -0.4), fwd: V.norm([-0.05, -0.27, -1]) },
    hull: [
      { at: [0, -0.9, 0], r: 2.2 },
      { at: [0, -2.35, 0], r: 0.78 },
      { at: turned([0, -1.35, -1.75], BAY_YAW), r: 0.78 },
      ...LEG_YAW.flatMap(yaw => [
        ...legPoints(yaw, [[0.42, 0.2], [0.6, 0.24], [0.74, 0.2], [0.87, 0.2]]),
        { at: turned([0, SOLE + 0.02, -FOOT_RADIUS], yaw), r: PAD },
      ]),
    ],
  };

  LUA.landerModel = {
    BONES, ANCHORS,
    /** Monta a malha inteira. */
    build(seed = 11) {
      const b = new LUA.MeshBuilder(BONES), rng = new M.Rng(seed);
      for (const part of [descentStage, garage, legs, porch, cabin, thrusters, antennas]) part(b, rng);
      return b.build();
    },
    /** Só o que o piloto vê de dentro, em volta da janela. */
    buildCockpit() {
      const b = new LUA.MeshBuilder([BONES[0]]);
      cockpit(b);
      return b.build();
    },
    /**
     * Ajusta o esqueleto; quem chama faz rig.solve depois.
     * @param {LUA.Rig} rig
     * @param {object} state legs: compressão de cada perna (m) · probes: 1 esticadas, 0 dobradas · hatch e bay: 0
     *   fechado a 1 aberto · slope: inclinação da rampa (rad) · dish: [yaw, pitch] da antena
     */
    pose(rig, {
      legs: squeeze = [0, 0, 0, 0], probes = 1, hatch = 0, bay = 0, slope: tilt = 0.55, dish = [0, 0.26],
    }) {
      LEG_YAW.forEach((yaw, k) => {
        const hip = turned(HIP, yaw), rest = V.sub(turned(ANKLE, yaw), hip), up = [0, squeeze[k], 0];
        rig.move('foot' + k, up).rot('leg' + k, Q.between(V.norm(rest), V.norm(V.add(rest, up))));
        if (k) rig.rot('probe' + k, Q.axis(turned([1, 0, 0], yaw), (1 - probes) * 97 * DEG));
      });
      const across = turned([1, 0, 0], BAY_YAW);
      rig.rot('hatch', Q.y(-smooth(0, 1, hatch) * 112 * DEG))
        .rot('bay', Q.axis(across, -smooth(0, 0.75, bay) * (Math.PI / 2 + tilt)))
        .rot('ramp', Q.axis(across, -smooth(0.45, 1, bay) * Math.PI))
        .rot('dish', Q.euler(dish[0], dish[1]));
      return rig;
    },
  };

  LUA.showcase = LUA.showcase || {};
  LUA.showcase.lander = stage => {
    const rig = new LUA.Rig(BONES), built = LUA.landerModel.build();
    console.log(`nave: ${built.triangles} triângulos, ${built.count} vértices, ${BONES.length} ossos`);
    return {
      objects: [{ mesh: LUA.gl.model(stage.gl, built), rig, dust: 0.18, dustTop: 2, glow: 3 }],
      update(t, { hatch = 0, bay = 0, legs = 0, probes = 0, lift = 0 }) {
        LUA.landerModel.pose(rig, { hatch, bay, legs: [legs, legs, legs, legs], probes }).solve(
          LUA.mat4.trs([0, stage.terrain.height(0, 0) - SOLE - legs + lift, 0])
        );
      },
    };
  };
})();
