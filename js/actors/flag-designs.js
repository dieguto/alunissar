// PROTOTYPE - NOT FOR PRODUCTION
// Desenhos das bandeiras em Canvas 2D, com as proporções e cores oficiais. O mesmo desenho serve para o
// pano fincado no chão e para as bandeirinhas coladas na nave, no traje e no robô.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const { TAU, DEG } = LUA.math;

  // Estrelas da bandeira do Brasil: x, y e raio, com 210 unidades por módulo (a bandeira tem 20 x 14 módulos)
  const BRAZIL_STARS = [
    [-600, -132, 31.5], [-535, 177, 31.5], [-625, 243, 26], [-463, 132, 15], [-382, 250, 26], [-404, 323, 21],
    [228, -228, 31.5], [515, 258, 31.5], [617, 265, 21], [545, 323, 26], [368, 477, 26], [367, 551, 21],
    [441, 419, 21], [500, 382, 26], [365, 405, 21], [-280, 30, 26], [200, -37, 21], [0, 330, 31.5],
    [85, 184, 26], [0, 118, 26], [-74, 184, 21], [-37, 235, 15], [220, 495, 26], [283, 430, 21],
    [162, 412, 21], [-295, 390, 31.5], [0, 575, 10.5],
  ];

  const fill = (ctx, color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const disc = (ctx, color, x, y, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };

  /** Estrela de cinco pontas. @param {number} [up] para onde aponta uma das pontas (rad) */
  function star(ctx, x, y, r, up = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = up + i * TAU / 10, k = i % 2 ? r * 0.382 : r;
      ctx.lineTo(x + k * Math.cos(a), y + k * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  }

  /** Escreve ao longo de um arco, da esquerda para a direita, entre os ângulos dados (medidos da vertical). */
  function arcText(ctx, text, cx, cy, radius, from, to) {
    const wide = [...text].map(c => ctx.measureText(c).width), total = wide.reduce((a, b) => a + b, 0);
    let run = 0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...text].forEach((c, i) => {
      const a = from + (to - from) * (run + wide[i] / 2) / total;
      run += wide[i];
      ctx.save();
      ctx.translate(cx + radius * Math.sin(a), cy - radius * Math.cos(a));
      ctx.rotate(a);
      ctx.fillText(c, 0, 0);
      ctx.restore();
    });
  }

  function brazil(ctx, w, h) {
    fill(ctx, '#009440', 0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(w / 4200, h / 2940);
    ctx.fillStyle = '#ffcb00';
    ctx.beginPath();
    [[-1743, 0], [0, 1113], [1743, 0], [0, -1113]].forEach(p => ctx.lineTo(...p));
    ctx.fill();
    disc(ctx, '#302681', 0, 0, 735);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, 735, 0, TAU);
    ctx.clip();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 105;
    ctx.beginPath();
    ctx.arc(-420, 1470, 1732.5, 0, TAU);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#009440';
    ctx.font = 'bold 86px "Arial Narrow", Arial, sans-serif';
    arcText(ctx, 'ORDEM E PROGRESSO', -420, 1474, 1732, -6.6 * DEG, 38.4 * DEG);
    ctx.fillStyle = '#fff';
    for (const s of BRAZIL_STARS) star(ctx, ...s);
  }

  function earth(ctx, w, h) {
    const x = w / 2, y = h / 2, r = h * 0.25;
    fill(ctx, '#0b1f4d', 0, 0, w, h);
    ctx.strokeStyle = '#e9eef7';
    ctx.lineWidth = h * 0.012;
    ctx.beginPath();
    ctx.ellipse(x, y, h * 0.4, h * 0.4, 0, 0, TAU);
    ctx.stroke();
    disc(ctx, '#2f7fd6', x, y, r);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = '#58b368';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.34, y + r * 0.02, r * 0.36, r * 0.66, -0.35, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + r * 0.62, y - r * 0.24, r * 0.36, r * 0.55, 0.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = r * 0.12;
    for (const [dy, a, b] of [[-0.62, -0.5, 0.7], [0.12, -0.9, 0.1], [0.55, -0.2, 0.9]]) {
      ctx.beginPath();
      ctx.moveTo(x + r * a, y + r * dy);
      ctx.quadraticCurveTo(x + r * (a + b) / 2, y + r * (dy - 0.2), x + r * b, y + r * dy);
      ctx.stroke();
    }
    ctx.restore();
    disc(ctx, '#e9eef7', x + h * 0.4 * Math.cos(-0.7), y + h * 0.4 * Math.sin(-0.7), h * 0.055);
  }

  function pirate(ctx, w, h) {
    fill(ctx, '#111114', 0, 0, w, h);
    const x = w / 2, y = h * 0.42, r = h * 0.2, bone = '#e8e4d8';
    ctx.strokeStyle = bone;
    ctx.lineCap = 'round';
    ctx.lineWidth = h * 0.06;
    ctx.fillStyle = bone;
    for (const s of [-1, 1]) {
      const a = [x - s * h * 0.36, h * 0.52], b = [x + s * h * 0.36, h * 0.88];
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
      for (const [px, py] of [a, b]) {
        for (const d of [-1, 1]) disc(ctx, bone, px + d * h * 0.012, py - d * s * h * 0.04, h * 0.045);
      }
    }
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.95, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x - r * 0.58, y + r * 0.45, r * 1.16, r * 0.85, r * 0.18);
    ctx.fill();
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#111114';
      ctx.beginPath();
      ctx.ellipse(x + s * r * 0.42, y + r * 0.08, r * 0.25, r * 0.29, 0, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.38);
    ctx.lineTo(x - r * 0.12, y + r * 0.62);
    ctx.lineTo(x + r * 0.12, y + r * 0.62);
    ctx.fill();
    for (const d of [-0.28, 0, 0.28]) fill(ctx, '#111114', x + r * d - r * 0.03, y + r * 0.88, r * 0.06, r * 0.42);
  }

  function japan(ctx, w, h) {
    fill(ctx, '#ffffff', 0, 0, w, h);
    disc(ctx, '#bc002d', w / 2, h / 2, h * 0.3);
  }

  function usa(ctx, w, h) {
    for (let i = 0; i < 13; i++) fill(ctx, i % 2 ? '#ffffff' : '#b31942', 0, h * i / 13, w, h / 13 + 1);
    const uw = w * 0.4, uh = h * 7 / 13;
    fill(ctx, '#0a3161', 0, 0, uw, uh);
    ctx.fillStyle = '#ffffff';
    for (let j = 0; j < 9; j++) {
      for (let i = 0; i < 11; i++) if ((i + j) % 2 === 0) star(ctx, uw * (i + 1) / 12, uh * (j + 1) / 10, h * 0.031);
    }
  }

  function china(ctx, w, h) {
    const u = h / 20, big = [5 * u, 5 * u]; // o desenho oficial cabe numa grade de 30 x 20
    fill(ctx, '#ee1c25', 0, 0, w, h);
    ctx.fillStyle = '#ffff00';
    star(ctx, ...big, 3 * u);
    for (const [x, y] of [[10, 2], [12, 4], [12, 7], [10, 9]]) { // cada uma aponta para a maior
      star(ctx, x * u, y * u, u, Math.atan2(big[1] - y * u, big[0] - x * u));
    }
  }

  function russia(ctx, w, h) {
    ['#ffffff', '#0039a6', '#d52b1e'].forEach((color, i) => fill(ctx, color, 0, h * i / 3, w, h / 3 + 1));
  }

  function india(ctx, w, h) {
    ['#ff9933', '#ffffff', '#138808'].forEach((color, i) => fill(ctx, color, 0, h * i / 3, w, h / 3 + 1));
    const x = w / 2, y = h / 2, r = h * 0.154, navy = '#000080';
    ctx.strokeStyle = navy;
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.94, 0, TAU);
    ctx.stroke();
    disc(ctx, navy, x, y, r * 0.18);
    ctx.lineWidth = r * 0.055;
    for (let i = 0; i < 24; i++) {
      const a = i * TAU / 24, b = a + TAU / 48;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r * 0.9 * Math.cos(a), y + r * 0.9 * Math.sin(a));
      ctx.stroke();
      disc(ctx, navy, x + r * 0.84 * Math.cos(b), y + r * 0.84 * Math.sin(b), r * 0.05);
    }
  }

  function portugal(ctx, w, h) {
    fill(ctx, '#da291c', 0, 0, w, h);
    fill(ctx, '#046a38', 0, 0, w * 0.4, h);
    const x = w * 0.4, y = h / 2, r = h * 0.25;
    ctx.strokeStyle = '#ffe900';
    ctx.lineWidth = h * 0.028;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = h * 0.02;
    for (const [a, b, t] of [[r, r * 0.3, 0.45], [r, r * 0.3, -0.45], [r * 0.3, r, 0], [r, r * 0.12, 0]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, a, b, t, 0, TAU);
      ctx.stroke();
    }
    const shield = (sx, sy, s, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(sx - s, sy - s * 1.1);
      ctx.lineTo(sx + s, sy - s * 1.1);
      ctx.lineTo(sx + s, sy + s * 0.2);
      ctx.arc(sx, sy + s * 0.2, s, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
    };
    shield(x, y, h * 0.15, '#da291c');
    shield(x, y, h * 0.1, '#ffffff');
    for (const [dx, dy] of [[0, -0.055], [0, 0.01], [0, 0.07], [-0.052, 0.01], [0.052, 0.01]]) {
      shield(x + h * dx, y + h * dy, h * 0.019, '#003399');
    }
    for (const [dx, dy] of [
      [-0.12, -0.13], [0, -0.13], [0.12, -0.13], [-0.125, -0.02], [0.125, -0.02], [-0.1, 0.09], [0.1, 0.09],
    ]) {
      fill(ctx, '#ffe900', x + h * dx - h * 0.014, y + h * dy - h * 0.014, h * 0.028, h * 0.028);
    }
  }

  function blank(ctx, w, h) { fill(ctx, '#f2f0ea', 0, 0, w, h); }
  let images = 0; // quantas imagens próprias já foram usadas: muda a versão para a textura ser refeita

  /** Desenhos disponíveis: ratio = largura / altura; draw pinta com a origem no canto de cima, do lado do mastro. */
  LUA.flagDesigns = [
    { id: 'brasil', name: 'Brasil', ratio: 10 / 7, draw: brazil },
    { id: 'terra', name: 'Terra', ratio: 3 / 2, draw: earth },
    { id: 'pirata', name: 'Pirata', ratio: 3 / 2, draw: pirate },
    { id: 'japao', name: 'Japão', ratio: 3 / 2, draw: japan },
    { id: 'eua', name: 'Estados Unidos', ratio: 1.9, draw: usa },
    { id: 'portugal', name: 'Portugal', ratio: 3 / 2, draw: portugal },
    { id: 'branca', name: 'Branca', ratio: 3 / 2, draw: blank },
    { id: 'china', name: 'China', ratio: 3 / 2, draw: china },
    { id: 'russia', name: 'Rússia', ratio: 3 / 2, draw: russia },
    { id: 'india', name: 'Índia', ratio: 3 / 2, draw: india },
  ];

  /**
   * Bandeira com a imagem de quem joga, sem distorcer: a proporção do pano segue a da imagem.
   * @param {CanvasImageSource & {width: number, height: number}} image @returns {number} índice do desenho
   */
  LUA.customFlag = function (image) {
    const ratio = Math.min(2, Math.max(1, image.width / image.height));
    const design = {
      id: 'sua', name: 'Sua imagem', ratio, version: ++images,
      draw(ctx, w, h) {
        const k = Math.max(w / image.width, h / image.height), iw = image.width * k, ih = image.height * k;
        fill(ctx, '#ffffff', 0, 0, w, h);
        ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
      },
    };
    const at = LUA.flagDesigns.findIndex(d => d.id === 'sua');
    if (at < 0) return LUA.flagDesigns.push(design) - 1;
    LUA.flagDesigns[at] = design;
    return at;
  };

  // bandeirinhas coladas: todas do mesmo tamanho, para uma poder ficar no lugar da outra
  for (const { id } of CONFIG.nations) LUA.atlas.add(id, 128, 90, LUA.flagDesigns.find(d => d.id === id).draw);
})();
