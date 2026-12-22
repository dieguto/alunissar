// PROTOTYPE - NOT FOR PRODUCTION
// Joga sozinho: abre o jogo sem janela, segura o relógio e aperta teclas como uma pessoa. Serve aos testes e
// às fotos de evidência.
import { openPage } from './browser.mjs';

const TICK = 1 / 60;

/**
 * Roda dentro da página e cria `play`, o conjunto de mãos do jogador automático. É passada como texto, então
 * só enxerga o que recebe e o que existe na página.
 */
function hands(tick) {
  const { game } = window, text = id => document.getElementById(id);
  const frame = keys => {
    game.input.held = new Set(keys);
    game.update(tick);
  };
  window.play = {
    /** Segura `keys` por `seconds`. Com `until`, para quando ela vale e devolve em quantos segundos (ou -1). */
    step(seconds, keys = [], until = null) {
      const n = Math.round(seconds / tick);
      for (let i = 0; i < n; i++) {
        frame(keys);
        if (until && until(game)) {
          game.input.held.clear();
          return i * tick;
        }
      }
      game.input.held.clear();
      return until ? -1 : seconds;
    },
    /** Aperta e solta uma tecla. */
    tap(code) {
      game.input.fresh.add(code);
      frame([]);
    },
    /** Vai até perto de (x, z), com a câmera virada para lá. Devolve quantos segundos levou, ou -1. */
    go(x, z, near = 1.5, limit = 260, keys = ['KeyW', 'ShiftLeft']) {
      let stuck = 0, dodge = 0;
      for (let t = 0; t < limit; t += tick) {
        const p = game.mode.focus(), dx = x - p[0], dz = z - p[2];
        if (Math.hypot(dx, dz) < near) {
          game.input.held.clear();
          return Math.round(t);
        }
        stuck = game.mode.me.walker.speed < 0.6 ? stuck + tick : 0;
        if (stuck > 0.8) { // tem pedra na frente: contorna
          dodge = 1.6;
          stuck = 0;
        }
        dodge = Math.max(0, dodge - tick);
        game.camera.yaw = Math.atan2(-dx, -dz) + (dodge > 0 ? 1.1 : 0);
        frame(keys);
      }
      return -1;
    },
    /** Finca uma bandeira onde está e espera ela ficar de pé. */
    plant() {
      const before = game.mission.stats.flags;
      play.tap('KeyF');
      return play.step(6, [], g => g.mission.stats.flags > before) >= 0;
    },
    /** O que interessa saber de fora. */
    state() {
      const { ship, flags } = game.world, l = ship.lander, me = game.mode.me;
      const round = v => +v.toFixed(2);
      return {
        mode: game.modeName,
        who: game.mode.who,
        time: round(game.time),
        altitude: round(l.altitude),
        landed: l.landed,
        crashed: l.crashed,
        fuel: round(l.fuel),
        off: round(Math.hypot(l.pos[0], l.pos[2])),
        done: game.mission.sites.filter(s => s.done).map(s => s.id),
        flags: flags.length,
        radio: text('radio').hidden ? '' : text('radio').lastElementChild.textContent,
        card: text('card').hidden ? '' : text('card').innerText,
        me: me ? me.pos.map(round) : null,
        cold: game.mode.cold,
      };
    },
  };
}

/** Abre o jogo com o relógio parado. @param {{width?: number, height?: number, query?: string}} [o] */
export async function openGame(o = {}) {
  const page = await openPage({ page: 'index.html', width: 1280, height: 720, ...o });
  await page.until('window.game', 60000);
  await page.eval(`game.manual = true; (${hands})(${TICK})`);
  /** Desenha o instante atual e fotografa a página, com o painel. */
  page.photo = async file => {
    await page.eval('game.draw(); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await page.shot(file);
  };
  return page;
}
