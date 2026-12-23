// PROTOTYPE - NOT FOR PRODUCTION
// Teclado, mouse e controle viram um só estado: teclas apertadas, teclas recém-apertadas, quanto olhar para
// o lado e quanto de zoom. As teclas são lidas pela posição física (event.code), então WASD vale em qualquer
// layout. Ctrl fica de fora de propósito: Ctrl+W fecha a aba. Com o mouse preso, os botões dele são as teclas Mouse0
// (esquerdo) e Mouse2 (direito).
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const { clamp } = LUA.math;

  const HELD_BY_BROWSER = new Set([
    'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Quote', 'Backspace',
  ]);
  /** Botões de ombro, esquerdo e direito, em cada modo de jogo. */
  const SHOULDERS = { flight: ['KeyQ', 'KeyE'], walk: ['KeyX', 'KeyZ'] };
  /** Os outros botões do controle padrão -> teclas. */
  const PAD = {
    0: 'Space',
    1: 'ShiftLeft',
    2: 'KeyE',
    3: 'KeyF',
    6: 'ShiftLeft',
    7: 'Space',
    8: 'KeyP',
    9: 'Escape',
    10: 'KeyL',
    11: 'KeyV',
    12: 'KeyR',
    13: 'KeyB',
    14: 'KeyC',
    15: 'KeyT',
  };
  const DEAD = 0.18, MAX_JUMP = 220; // zona morta dos direcionais; maior salto de mouse aceito num evento (px)

  class Input {
    /** @param {HTMLElement} view onde o mouse é capturado */
    constructor(view) {
      this.view = view;
      this.held = new Set();
      this.fresh = new Set();
      this.padHeld = new Set();
      this.padAxes = [0, 0, 0, 0];
      this.turn = [0, 0];
      this.wheel = 0;
      this.dragging = false;
      /** Modo de jogo, para os botões de ombro do controle. */
      this.scheme = 'flight';
      /** Só com o jogo rolando a página captura mouse e teclas; nos menus o navegador funciona normalmente. */
      this.playing = false;
      this.onPause = () => { };
      this.onKey = () => { };
      this.listen();
    }

    listen() {
      addEventListener('keydown', e => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        this.onKey(e);
        if (!this.playing) return;
        if (HELD_BY_BROWSER.has(e.code)) e.preventDefault();
        if (!e.repeat) {
          this.held.add(e.code);
          this.fresh.add(e.code);
        }
      });
      addEventListener('keyup', e => this.held.delete(e.code));
      addEventListener('blur', () => {
        this.release();
        if (this.playing) this.onPause();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.playing) this.onPause();
      });

      this.view.addEventListener('mousedown', e => {
        if (!this.playing) return;
        this.dragging = true;
        if (!this.locked) { // o clique que prende o mouse não vale como tecla
          if (e.button === 0) this.capture();
          return;
        }
        this.held.add('Mouse' + e.button);
        this.fresh.add('Mouse' + e.button);
      });
      addEventListener('mouseup', e => {
        this.dragging = false;
        this.held.delete('Mouse' + e.button);
      });
      addEventListener('mousemove', e => {
        if (!this.playing || !(this.locked || this.dragging)) return;
        // o Windows às vezes manda um salto falso
        if (Math.abs(e.movementX) > MAX_JUMP || Math.abs(e.movementY) > MAX_JUMP) return;
        this.turn[0] += e.movementX;
        this.turn[1] += e.movementY;
      });
      this.view.addEventListener('wheel', e => {
        if (!this.playing) return;
        e.preventDefault();
        this.wheel += clamp(e.deltaY, -120, 120) / 120;
      }, { passive: false });
      this.view.addEventListener('contextmenu', e => e.preventDefault());
      // com o mouse preso, o Esc só avisa por aqui
      document.addEventListener('pointerlockchange', () => {
        if (!this.locked && this.playing) this.onPause();
      });
    }

    get locked() { return document.pointerLockElement === this.view; }

    /** Prende o mouse. O navegador recusa sem clique ou logo depois de um Esc: aí vale arrastar com o botão. */
    capture() {
      if (this.locked || !this.view.requestPointerLock) return;
      const asked = this.view.requestPointerLock();
      if (asked && asked.catch) asked.catch(() => { });
    }

    free() { if (this.locked) document.exitPointerLock(); }

    release() {
      this.held.clear();
      this.padHeld.clear();
      this.dragging = false;
    }

    /** Apertada agora. Um toque mais curto que um quadro também conta, no quadro em que chegou. */
    down(code) { return this.held.has(code) || this.padHeld.has(code) || this.fresh.has(code); }
    /** Verdadeiro só no quadro em que a tecla desceu. */
    hit(code) { return this.fresh.has(code); }
    axis(minus, plus) { return (this.down(plus) ? 1 : 0) - (this.down(minus) ? 1 : 0); }

    /** Direção pedida, [direita, frente], de comprimento até 1. */
    stick() {
      const x = clamp(this.axis('KeyA', 'KeyD') + this.axis('ArrowLeft', 'ArrowRight') + this.padAxes[0], -1, 1);
      const y = clamp(this.axis('KeyS', 'KeyW') + this.axis('ArrowDown', 'ArrowUp') - this.padAxes[1], -1, 1);
      const l = Math.max(1, Math.hypot(x, y));
      return [x / l, y / l];
    }

    /** Quanto olhar neste quadro, em radianos: [para a direita, para baixo]. */
    look(dt) {
      const T = LUA.tune, k = T.mouse_speed, p = T.pad_speed * dt;
      return [this.turn[0] * k + this.padAxes[2] * p, this.turn[1] * k + this.padAxes[3] * p];
    }

    /** Lê o controle; chamar no começo do quadro. */
    poll() {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
      const pad = pads.find(p => p && p.connected && p.mapping === 'standard');
      const now = new Set(), [left, right] = SHOULDERS[this.scheme], map = { ...PAD, 4: left, 5: right };
      this.padAxes = pad ? [0, 1, 2, 3].map(i => {
        const v = pad.axes[i] || 0, a = Math.abs(v);
        return a < DEAD ? 0 : Math.sign(v) * (a - DEAD) / (1 - DEAD);
      }) : [0, 0, 0, 0];
      if (pad) pad.buttons.forEach((b, i) => {
        if (b.pressed && map[i]) now.add(map[i]);
      });
      for (const code of now) {
        if (!this.padHeld.has(code)) {
          this.fresh.add(code);
          if (code === 'Escape' && this.playing) this.onPause();
        }
      }
      this.padHeld = now;
    }

    /** Esquece o que valia só neste quadro. */
    endFrame() {
      this.fresh.clear();
      this.turn = [0, 0];
      this.wheel = 0;
    }
  }

  LUA.Input = Input;
})();
