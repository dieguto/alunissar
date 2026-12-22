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
    nations: 4,
  };
  const $ = id => document.getElementById(id);

  class Menu {
    /** @param {{onChange: (settings: object, name: string) => void}} o */
    constructor({ onChange }) {
      this.root = $('menu');
      this.form = $('settings');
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
      this.flags = CONFIG.nations.map((nation, i) => this.flagButton(nation, i + 1));
      addEventListener('keydown', e => {
        if (!this.visible && $('card').hidden) return;
        if (e.target.matches && e.target.matches('input, select')) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.code], more = { ArrowRight: 1, ArrowLeft: -1 }[e.code];
        if (step) this.step(step); else if (more) this.addNations(more);
        if (step || more) e.preventDefault();
      });
    }

    // ---- quantas nações
    /** Uma bandeira da fileira: escolher a quarta põe as quatro primeiras na partida. */
    flagButton(nation, count) {
      const b = document.createElement('button'), img = document.createElement('img');
      img.src = LUA.flagIcon(LUA.nationFlag(nation));
      img.alt = '';
      b.title = `${LUA.text.contenders(count)}: ${count > 1 ? 'até ' : ''}${nation.name}`;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', b.title);
      b.tabIndex = -1;
      b.append(img);
      b.onclick = () => this.change('nations', count);
      $('nations').append(b);
      return b;
    }

    /** Uma a mais ou a menos, só na tela de título. */
    addNations(d) {
      const { nations } = this.settings, next = Math.min(Math.max(nations + d, 1), CONFIG.nations.length);
      if (this.visible && this.page === 'title' && next !== nations) this.change('nations', next);
    }

    /** Acende as nações escolhidas e troca o que a tela de título diz e oferece. */
    showNations() {
      const { nations } = this.settings, saved = nations === 1 ? LUA.store.read('mission', null) : null;
      this.flags.forEach((b, i) => {
        b.classList.toggle('on', i < nations);
        b.setAttribute('aria-checked', String(i === nations - 1));
      });
      $('count').textContent = LUA.text.contenders(nations);
      $('lead').textContent = LUA.text.lead(CONFIG.nations.slice(0, nations));
      $('resume-save').hidden = !saved;
      if (saved) $('resume-save').textContent = `Continuar com ${saved.done.length} de ${CONFIG.sites.length}`;
    }

    /** Muda uma opção por fora do formulário (teclas M e G). */
    change(name, value) {
      this.settings[name] = value;
      const input = this.form.querySelector(`[name=${name}]`);
      if (input && input.type === 'checkbox') input.checked = value;
      LUA.store.write('settings', this.settings);
      if (name === 'nations') this.showNations();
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

    /** Os que as setas percorrem: a fileira de nações anda para os lados, à parte. */
    buttons() {
      const box = this.visible ? this.root.querySelector(`[data-for=${this.page}]`) : $('card');
      return [...box.querySelectorAll('nav button')].filter(b => !b.hidden);
    }

    step(d) {
      const list = this.buttons(), i = list.indexOf(document.activeElement);
      if (list.length) list[(i + d + list.length) % list.length].focus();
    }

    /** Controle nos menus: direcional escolhe, A confirma, B volta. @param {LUA.Input} input */
    pad(input) {
      if (input.hit('KeyC')) this.addNations(-1);
      if (input.hit('KeyT')) this.addNations(1);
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
