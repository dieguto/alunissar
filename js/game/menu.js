// PROTOTYPE - NOT FOR PRODUCTION
// Telas de título, pausa, teclas e opções, mais o que fica guardado entre partidas.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};

  /** Guarda em localStorage. Se o navegador não deixar, o jogo segue sem memória. */
  LUA.store = {
    read(key, fallback) {
      try {
        const text = localStorage.getItem('alunissar.' + key);
        return text ? JSON.parse(text) : fallback;
      } catch {
        return fallback;
      }
    },
    write(key, value) {
      try {
        if (value === null) {
          localStorage.removeItem('alunissar.' + key);
        } else {
          localStorage.setItem('alunissar.' + key, JSON.stringify(value));
        }
      } catch { /* sem espaço ou sem permissão */ }
    },
  };

  const DEFAULTS = {
    volume: 0.8,
    music: 0.5,
    mouse: 1,
    text: 1,
    quality: 'auto',
    assist: true,
    invert: false,
    shake: true,
    muted: false,
  };

  class Menu {
    /** @param {{onChange: (settings: object, name: string) => void}} o */
    constructor({ onChange }) {
      this.root = document.getElementById('menu');
      this.form = document.getElementById('settings');
      this.trail = [];
      this.onChange = onChange;
      this.settings = { ...DEFAULTS, ...LUA.store.read('settings', {}) };
      for (const input of this.form.querySelectorAll('[name]')) {
        if (input.type === 'checkbox') {
          input.checked = this.settings[input.name];
        } else {
          input.value = this.settings[input.name];
        }
        input.addEventListener('input', () => this.change(
          input.name, input.type === 'checkbox' ? input.checked : input.type === 'range' ? +input.value : input.value
        ));
      }
      this.root.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.open) {
          this.open(b.dataset.open);
        } else if ('back' in b.dataset) this.back();
      });
      addEventListener('keydown', e => {
        if (!this.visible && document.getElementById('card').hidden) return;
        if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
          if (e.target.matches && e.target.matches('input, select')) return;
          e.preventDefault();
          this.step(e.code === 'ArrowDown' ? 1 : -1);
        }
      });
    }

    /** Muda uma opção por fora do formulário (teclas M e G). */
    change(name, value) {
      this.settings[name] = value;
      const input = this.form.querySelector(`[name=${name}]`);
      if (input && input.type === 'checkbox') input.checked = value;
      LUA.store.write('settings', this.settings);
      this.onChange(this.settings, name);
    }

    get visible() { return !this.root.hidden; }
    get page() { return this.root.dataset.page; }

    open(page) {
      if (this.visible && this.page !== page) this.trail.push(this.page);
      this.show(page);
    }

    show(page) {
      this.root.hidden = false;
      this.root.dataset.page = page;
      const first = this.buttons()[0];
      if (first) first.focus();
    }

    back() {
      const page = this.trail.pop();
      if (page) this.show(page);
      return !!page;
    }

    close() {
      this.root.hidden = true;
      this.trail = [];
      if (document.activeElement) document.activeElement.blur();
    }

    buttons() {
      const box = this.visible ? this.root.querySelector(`[data-for=${this.page}]`) : document.getElementById('card');
      return [...box.querySelectorAll('button')].filter(b => !b.hidden);
    }

    step(d) {
      const list = this.buttons(), i = list.indexOf(document.activeElement);
      if (list.length) list[(i + d + list.length) % list.length].focus();
    }

    /** Controle nos menus: direcional escolhe, A confirma, B volta. @param {LUA.Input} input */
    pad(input) {
      if (input.hit('KeyR')) this.step(-1);
      if (input.hit('KeyB')) this.step(1);
      if (input.hit('Space') && document.activeElement && document.activeElement.click) {
        document.activeElement.click();
      }
      if (input.hit('ShiftLeft')) this.back();
    }
  }

  LUA.Menu = Menu;
})();
