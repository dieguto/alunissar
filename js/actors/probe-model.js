// PROTOTYPE - NOT FOR PRODUCTION
// Sonda Perdida: uma sonda antiga que caiu torta e ficou. Esfera de metal com pétalas abertas, três pernas
// (uma quebrada), um painel solar partido e uma luz que ainda pisca.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const PAINT = {
    steel: { color: '#b9b6ae', metal: 1, rough: 0.42 },
    dark: { color: '#23262b', rough: 0.6 },
    foil: { color: '#c98a3a', metal: 1, rough: 0.3, foil: 1 },
    cell: { color: '#141d3a', metal: 0.4, rough: 0.24 },
    frame: { color: '#8c8f94', metal: 1, rough: 0.35 },
    light: { color: '#ff5a36', glow: 1 },
  };
  const BONES = [
    { name: 'body', at: [0, 0, 0] },
    { name: 'lamp', parent: 'body', at: [0, 1.72, 0] },
    { name: 'panel', at: [0, 0, 0] },
  ];

  function leg(b, yaw, reach, foot) {
    b.push()
      .turnY(yaw)
      .paint(PAINT.steel)
      .strut([0, 0.55, -0.42], [0, foot, -reach], 0.034)
      .strut([-0.24, 0.34, -0.4], [0, foot + 0.08, -reach * 0.93], 0.02)
      .strut([0.24, 0.34, -0.4], [0, foot + 0.08, -reach * 0.93], 0.02);
    b.paint(PAINT.dark).push().move(0, foot, -reach).cylinder(0.17, 0.12, 0.05, { seg: 20 }).pop().pop();
  }

  function panel(b, wide) {
    b.paint(PAINT.frame).box(wide, 0.03, 0.62, 0.008).paint(PAINT.cell);
    const n = Math.round(wide / 0.2);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        b.push()
          .move((i - (n - 1) / 2) * wide / n, 0.017, (j - 1) * 0.2)
          .box(wide / n - 0.014, 0.006, 0.186, 0)
          .pop();
      }
    }
  }

  LUA.probeModel = {
    BONES,
    build() {
      const b = new LUA.MeshBuilder(BONES);
      b.bone('body').paint(PAINT.foil).push().move(0, 0.34, 0).cylinder(0.52, 0.4, 0.3, { seg: 28 }).pop();
      b.paint(PAINT.steel)
        .push()
        .move(0, 0.92, 0)
        .sphere(0.46, { seg: 36, rings: 22 })
        .paint(PAINT.dark)
        .torus(0.462, 0.018, { seg: 40, sides: 8 })
        .pop();
      // pétalas
      for (let i = 0; i < 4; i++) {
        b.push()
          .turnY(i * Math.PI / 2 + 0.4)
          .move(0, 0.62, -0.4)
          .turnX(-0.5 - 0.13 * i)
          .move(0, 0, -0.3)
          .paint(PAINT.steel)
          .box(0.42, 0.02, 0.56, 0.006)
          .pop();
      }
      b.paint(PAINT.steel)
        .strut([0, 1.3, 0], [0, 1.72, 0], 0.014)
        .strut([0.1, 1.28, 0], [0.42, 1.95, 0.1], 0.007)
        .strut([-0.1, 1.28, 0], [-0.5, 1.78, -0.12], 0.007)
        .strut([0, 1.28, 0.1], [0.05, 1.92, 0.46], 0.007);
      leg(b, 0.3, 1.05, 0.03);
      leg(b, 0.3 + Math.PI * 2 / 3, 1.0, 0.03);
      leg(b, 0.3 + Math.PI * 4 / 3, 0.62, -0.16);
      b.paint(PAINT.steel).strut([0.5, 0.95, 0], [0.86, 0.98, 0], 0.018).push().move(1.2, 0.98, 0).turnX(0.25);
      panel(b, 0.7);
      b.pop();
      b.bone('lamp').paint(PAINT.light).push().move(0, 1.74, 0).sphere(0.03, { seg: 12, rings: 8 }).pop();
      // o outro painel, caído longe
      b.bone('panel');
      panel(b, 1.3);
      return b.build();
    },
  };
})();
