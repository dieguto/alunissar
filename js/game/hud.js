// PROTOTYPE - NOT FOR PRODUCTION
// O painel sobre o jogo. Recebe números prontos e só mexe na página quando algo mudou.
'use strict';

(function () {
  const LUA = window.LUA = window.LUA || {};
  const M = LUA.math, { clamp, DEG } = M, num = LUA.number;
  const SPAN = 62 * DEG; // metade do que a bússola mostra
  const NEAR_GROUND = 40; // m: daqui para baixo a velocidade errada fica colorida
  const LAST_SECONDS = 45; // s de tanque que acendem o aviso
  const INK = '#f3eee2';
  const DIM = 'rgba(243,238,226,.6)';
  const AMBER = '#ffb547';
  const RED = '#ff7657';
  const $ = id => document.getElementById(id);
  /** Troca o texto só se for outro: escrever na página custa caro. */
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const make = (tag, text, parent) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (parent) parent.append(el);
    return el;
  };
  /** Cada par tecla, ação vira um elemento com a tecla desenhada na frente. */
  const keys = (tag, list) => list.map(([key, text]) => {
    const el = make(tag);
    make('kbd', key, el);
    el.append(text);
    return el;
  });

  class Hud {
    constructor() {
      this.el = Object.fromEntries(
        [
          'hud', 'visor', 'fade', 'compass', 'markers', 'checklist', 'panel', 'altitude', 'vertical', 'lateral',
          'drift', 'fuel', 'fuel-time', 'power', 'power-now', 'contact', 'mode', 'flag-choice', 'prompts', 'hints',
          'toast', 'radio', 'card', 'photo-keys',
        ].map(id => [id, $(id)])
      );
      this.timers = { toast: 0, hints: 0, 'flag-choice': 0, card: 0 };
      this.markerPool = [];
      this.wanted = false;
      this.off = false;
      this.keyOf = '';
    }

    /** @param {boolean} on */
    show(on) {
      this.wanted = on;
      this.refresh();
    }

    /** Esconde tudo a pedido de quem joga (tecla H) ou no modo foto. */
    mute(off) {
      this.off = off;
      this.refresh();
    }

    refresh() { this.el.hud.hidden = !this.wanted || this.off; }

    fade(k) {
      this.el.fade.style.opacity = k.toFixed(3);
      this.el.fade.hidden = k <= 0;
    }

    visor(on) { if (this.el.visor.hidden === on) this.el.visor.hidden = !on; }

    /** Tempo dos avisos que somem sozinhos. */
    update(dt) {
      for (const k of Object.keys(this.timers)) {
        if (this.timers[k] <= 0) continue;
        this.timers[k] -= dt;
        if (this.timers[k] > 0) continue;
        if (k === 'toast' || k === 'hints') this.el[k].classList.remove('on');
        else this.el[k].hidden = true;
      }
    }

    toast(text, seconds = 2.4) {
      put(this.el.toast, text);
      this.el.toast.classList.add('on');
      this.timers.toast = seconds;
    }

    /** @param {Array<[string, string]>} list pares tecla, ação */
    hints(list, seconds = 14) {
      this.el.hints.replaceChildren(...keys('li', list));
      this.el.hints.classList.add('on');
      this.timers.hints = seconds;
    }

    hideHints() { this.timers.hints = Math.min(this.timers.hints, 0.01); }

    prompts(list) {
      const key = JSON.stringify(list);
      if (key === this.keyOf) return;
      this.keyOf = key;
      this.el.prompts.replaceChildren(...keys('span', list));
    }

    /** Teclas do modo foto, fora do painel que ele esconde. @param {Array<[string, string]>|null} list */
    photo(list) {
      this.el['photo-keys'].hidden = !list;
      if (list) this.el['photo-keys'].replaceChildren(...keys('span', list));
    }

    /** Fala do rádio, ou null para apagar. */
    radio(line) {
      this.el.radio.hidden = !line;
      if (!line) return;
      put(this.el.radio.firstElementChild, LUA.text.speakers[line.who]);
      put(this.el.radio.lastElementChild, line.text);
    }

    /** Desenho escolhido, com uma miniatura. */
    flagChoice(design) {
      const box = this.el['flag-choice'], c = document.createElement('canvas');
      c.width = 180;
      c.height = Math.round(180 / design.ratio);
      design.draw(c.getContext('2d'), c.width, c.height);
      box.replaceChildren(c, design.name);
      box.hidden = false;
      this.timers['flag-choice'] = 4;
    }

    checklist(sites) {
      const key = sites.map(s => +s.done).join('');
      if (key === this.listKey) return;
      this.listKey = key;
      this.el.checklist.replaceChildren(...sites.map(s => {
        const li = make('li', LUA.text.sites[s.id].name);
        li.className = s.done ? 'done' : '';
        return li;
      }));
    }

    /**
     * Cartão com título, linhas de tabela e botões. Sem botões, some depois de `seconds`.
     * @param {{title: string, text?: string, rows?: Array<[string, string]>, actions?: Array<[string, Function]>,
     * seconds?: number}|null} c
     */
    card(c) {
      const el = this.el.card;
      if (!c) {
        el.hidden = true;
        this.timers.card = 0;
        return;
      }
      el.replaceChildren();
      make('h2', c.title, el);
      if (c.text) make('p', c.text, el);
      if (c.rows) {
        const table = make('table', undefined, el);
        for (const [a, b] of c.rows) {
          const tr = make('tr', undefined, table);
          make('td', a, tr);
          make('td', b, tr);
        }
      }
      if (c.actions) {
        const nav = make('nav', undefined, el);
        for (const [label, act] of c.actions) make('button', label, nav).onclick = act;
      }
      el.hidden = false;
      this.timers.card = c.actions ? 0 : c.seconds || 9;
      if (c.actions) el.querySelector('button').focus();
    }

    // ---- instrumentos ------------------------------------------------------------------------------------
    /** Desenha numa tela 2D no tamanho em que ela aparece. */
    paint(canvas, draw) {
      const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      draw(g, w, h);
    }

    /**
     * Nave: números, tanque e o ponteiro de deriva.
     * @param {{altitude: number, down: number, lateral: number, drift: number[], fuel: number, seconds: number,
     * throttle: number, contact: boolean, mode: string}|null} s
     *   down: m/s para baixo · drift: m/s [direita, frente] em relação à câmera · fuel e throttle de 0 a 1
     */
    flight(s) {
      const e = this.el;
      e.panel.hidden = !s;
      if (!s) return;
      const T = LUA.tune, close = s.altitude < NEAR_GROUND;
      const grade = (v, warn, bad) => !close ? '' : v > bad ? 'bad' : v > warn ? 'warn' : '';
      put(e.altitude, num(Math.max(0, s.altitude), s.altitude < 10 ? 1 : 0));
      put(e.vertical, `${s.down > 0.05 ? '↓' : s.down < -0.05 ? '↑' : ' '} ${num(Math.abs(s.down), 1)} m/s`);
      e.vertical.className = grade(s.down, T.hard_landing, T.crash_speed);
      put(e.lateral, `${num(s.lateral, 1)} m/s`);
      e.lateral.className = grade(s.lateral, T.crash_slide * 0.45, T.crash_slide);
      e.fuel.firstElementChild.style.transform = `scaleX(${s.fuel.toFixed(3)})`;
      put(e['fuel-time'], `${Math.round(s.seconds)} s`);
      e.fuel.parentElement.parentElement.className = s.seconds < LAST_SECONDS ? 'low' : '';
      e.power.firstElementChild.style.transform = `scaleX(${s.throttle.toFixed(3)})`;
      put(e['power-now'], `${Math.round(s.throttle * 100)}%`);
      e.contact.classList.toggle('on', s.contact);
      put(e.mode, LUA.text.modes[s.mode]);
      this.paint(e.drift, (g, w, h) => { // ponteiros cruzados: o centro é "parada em relação ao chão"
        const c = w / 2;
        const r = w / 2 - 3;
        const reach = 8;
        const x = clamp(s.drift[0] / reach, -1, 1) * r;
        const y = -clamp(s.drift[1] / reach, -1, 1) * r;
        g.lineWidth = 1;
        g.strokeStyle = 'rgba(243,238,226,.3)';
        g.beginPath();
        g.arc(c, c, r, 0, M.TAU);
        g.stroke();
        g.beginPath();
        g.arc(c, c, r * T.crash_slide / reach, 0, M.TAU);
        g.stroke();
        const color = close && s.lateral > T.crash_slide ? RED : AMBER;
        g.strokeStyle = INK;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(c + x, 4);
        g.lineTo(c + x, h - 4);
        g.moveTo(4, c + y);
        g.lineTo(w - 4, c + y);
        g.stroke();
        g.fillStyle = color;
        g.beginPath();
        g.arc(c + x, c + y, 3.5, 0, M.TAU);
        g.fill();
      });
    }

    /**
     * Bússola.
     * @param {number} yaw para onde a câmera olha
     * @param {Array<{angle: number, distance: number, name: string, quiet?: boolean,
     * kind: 'site'|'done'|'ship'|'robot'}>} items angle: rumo no mundo · quiet: o nome já aparece na paisagem
     */
    compass(yaw, items) {
      this.paint(this.el.compass, (g, w, h) => {
        const x = a => w / 2 - a / SPAN * w / 2;
        const font = getComputedStyle(this.el.compass).fontFamily;
        const px = h / 3.6;
        g.textAlign = 'center';
        g.shadowColor = 'rgba(0,0,0,.85)';
        g.shadowBlur = 5;
        for (let d = 0; d < 360; d += 15) {
          const a = M.angle(yaw, d * DEG);
          if (Math.abs(a) > SPAN) continue;
          const letter = { 0: 'N', 90: 'O', 180: 'S', 270: 'L' }[d];
          g.globalAlpha = 1 - (Math.abs(a) / SPAN) ** 3;
          g.fillStyle = DIM;
          if (letter) {
            g.font = `${px}px ${font}`;
            g.fillText(letter, x(a), px * 0.95);
          } else {
            g.fillRect(x(a) - 0.5, px * 0.45, 1, px * 0.4);
          }
        }
        let named = null;
        for (const it of items) {
          const a = M.angle(yaw, it.angle);
          const off = Math.abs(a) > SPAN * 0.97;
          const at = x(clamp(a, -SPAN * 0.97, SPAN * 0.97));
          const y = px * 1.55;
          const s = px * 0.33;
          g.globalAlpha = off ? 0.45 : 1;
          g.fillStyle = it.kind === 'site' ? AMBER : INK;
          g.strokeStyle = AMBER;
          g.lineWidth = 1.5;
          g.beginPath();
          if (it.kind === 'ship') {
            g.moveTo(at, y - s);
            g.lineTo(at + s, y + s);
            g.lineTo(at - s, y + s);
            g.closePath();
            g.fill();
          } else if (it.kind === 'robot') {
            g.arc(at, y, s * 0.8, 0, M.TAU);
            g.fill();
          } else {
            g.moveTo(at, y - s * 1.2);
            g.lineTo(at + s * 1.2, y);
            g.lineTo(at, y + s * 1.2);
            g.lineTo(at - s * 1.2, y);
            g.closePath();
            if (it.kind === 'done') g.stroke(); else g.fill();
          }
          if (!off && (!named || Math.abs(a) < Math.abs(named.a))) named = { a, at, it };
        }
        if (named && !named.it.quiet && Math.abs(named.a) < 0.2) {
          g.globalAlpha = 1;
          g.fillStyle = INK;
          g.font = `${px}px ${font}`;
          g.fillText(`${named.it.name}  ${num(named.it.distance)} m`, clamp(named.at, w * 0.2, w * 0.8), px * 2.95);
        }
      });
    }

    /** Etiquetas presas a pontos do mundo. @param {Array<{at: number[], text: string}>} list at: 0 a 1 na tela */
    markers(list) {
      while (this.markerPool.length < list.length) this.markerPool.push(make('span', '', this.el.markers));
      this.markerPool.forEach((el, i) => {
        const m = list[i];
        el.hidden = !m;
        if (!m) return;
        put(el, m.text);
        const [x, y] = [m.at[0] * innerWidth, m.at[1] * innerHeight].map(v => v.toFixed(1));
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -160%)`;
      });
    }
  }

  LUA.Hud = Hud;

  /** Rádio: uma fala por vez, na ordem, com os bipes e a voz. */
  class Radio {
    /** @param {{hud: Hud, audio: LUA.Audio}} o */
    constructor({ hud, audio }) { Object.assign(this, { hud, audio, queue: [], left: 0, said: new Set() }); }

    /**
     * @param {string|{who: string, text: string}} line nome em LUA.text.radio ou a própria fala
     * @param {{urgent?: boolean, once?: boolean, when?: () => boolean}} [o] urgent: corta o que estiver no ar ·
     *   once: nunca repete · when: conferido na hora de falar, para a fala não chegar atrasada
     */
    say(line, { urgent = false, once = false, when = null } = {}) {
      const said = typeof line === 'string' ? LUA.text.radio[line] : line;
      if (once && (this.said.has(said.text) || this.queue.some(q => q.text === said.text))) return;
      if (urgent) {
        this.queue = [];
        this.left = 0;
      }
      this.queue.push({ ...said, when });
    }

    clear() {
      this.queue = [];
      this.left = 0;
      this.hud.radio(null);
    }

    update(dt) {
      if (this.left > 0) {
        this.left -= dt;
        if (this.left <= 0) {
          this.audio.play('radioOut');
          this.hud.radio(null);
          this.left = -0.7;
        }
        return;
      }
      if (this.left < 0) {
        this.left = Math.min(0, this.left + dt);
        if (this.left < 0) return;
      }
      const line = this.queue.shift();
      if (!line || line.when && !line.when()) return;
      this.said.add(line.text);
      this.hud.radio(line);
      this.audio.play('radioIn');
      if (this.audio.ready) this.audio.voice(line.text, line.who === 'jaci' ? 148 : 112);
      this.left = Math.max(2.8, 1.3 + line.text.length * 0.062);
    }
  }

  LUA.Radio = Radio;
})();
