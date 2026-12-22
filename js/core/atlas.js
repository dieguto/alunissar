// PROTOTYPE - NOT FOR PRODUCTION
// Atlas de decalques: um único bitmap com bandeirinhas, nomes, listras, células solares. Cada módulo
// registra o que precisa e diz como desenhar em Canvas 2D; o empacotamento é por prateleiras.
// O retângulo de cada decalque não depende de tela, então os modelos também são montados nos testes.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const SIZE = 1024, PAD = 4, cells = new Map();
  let packed = false;

  function pack() {
    let x = PAD, y = PAD, shelf = 0;
    for (const c of [...cells.values()].sort((a, b) => b.h - a.h || b.w - a.w)) {
      if (x + c.w + PAD > SIZE) {
        x = PAD;
        y += shelf + PAD * 2;
        shelf = 0;
      }
      if (y + c.h + PAD > SIZE) throw new Error('atlas cheio ao encaixar ' + c.name);
      c.x = x;
      c.y = y;
      shelf = Math.max(shelf, c.h);
      x += c.w + PAD * 2;
    }
    packed = true;
  }

  LUA.atlas = {
    size: SIZE,
    /**
     * Registra um decalque. Chame ao carregar o módulo, antes de montar qualquer malha.
     * @param {string} name @param {number} w @param {number} h tamanho em pixels
     * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} draw com a origem no canto do decalque
     */
    add(name, w, h, draw) {
      if (packed) throw new Error('atlas já empacotado; registre antes: ' + name);
      cells.set(name, { name, w, h, draw, x: 0, y: 0 });
    },
    /** Retângulo [u, v, largura, altura] de 0 a 1. O v cresce para baixo, como na imagem. */
    rect(name) {
      if (!packed) pack();
      const c = cells.get(name);
      if (!c) throw new Error('decalque inexistente: ' + name);
      return [c.x / SIZE, c.y / SIZE, c.w / SIZE, c.h / SIZE];
    },
    /** Desenha tudo. O fundo é transparente: onde não há tinta aparece o material da peça. */
    paint() {
      if (!packed) pack();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      for (const c of cells.values()) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.beginPath();
        ctx.rect(0, 0, c.w, c.h);
        ctx.clip();
        c.draw(ctx, c.w, c.h);
        ctx.restore();
      }
      return canvas;
    },
  };

  LUA.atlas.add('blank', 8, 8, () => { }); // região vazia: a peça mostra só o próprio material
})();
