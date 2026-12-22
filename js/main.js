// PROTOTYPE - NOT FOR PRODUCTION
// Liga tudo: carrega em fatias para a barra andar, conecta os botões e roda o laço de quadros.
'use strict';

(async function () {
  const LUA = window.LUA, $ = id => document.getElementById(id), canvas = $('view');
  const SLICE = 24, LONGEST = 1 / 20; // ms de trabalho por fatia do carregamento; maior passo de tempo (s)

  /** Níveis de imagem. No automático o jogo desce um nível quando os quadros atrasam. */
  const LEVELS = [
    { dpr: 1.5, scale: 1, samples: 4 },
    { dpr: 1, scale: 1, samples: 4 },
    { dpr: 1, scale: 0.8, samples: 4 },
    { dpr: 1, scale: 0.62, samples: 2 },
  ];
  const FIXED = { high: 0, medium: 2, low: 3 };

  class Quality {
    constructor(renderer) { Object.assign(this, { renderer, auto: true, level: 0, frames: 0, sum: 0, rest: 2 }); }

    choose(name) {
      this.auto = name === 'auto';
      this.level = this.auto ? 0 : FIXED[name];
      this.apply();
    }

    apply() {
      const l = LEVELS[this.level], dpr = Math.min(devicePixelRatio || 1, l.dpr);
      this.renderer.scale = l.scale;
      this.renderer.samples = l.samples;
      this.renderer.resize(innerWidth * dpr, innerHeight * dpr);
      this.frames = this.sum = 0;
      this.rest = 2;
    }

    measure(dt) {
      if (!this.auto || dt > 0.25 || document.hidden) return;
      if (this.rest > 0) {
        this.rest -= dt;
        return;
      }
      this.sum += dt;
      if (++this.frames < 50) return;
      const mean = this.sum / this.frames;
      this.frames = this.sum = 0;
      if (mean > 1 / 42 && this.level < LEVELS.length - 1) {
        this.level++;
        this.apply();
      }
    }
  }

  const menu = new LUA.Menu({ onChange: (s, name) => settle(s, name) });
  const audio = new LUA.Audio({
    volume: () => menu.settings.volume,
    music: () => menu.settings.music * (game && game.modeName === 'title' ? 1 : 0.6),
  });
  let game = null, quality = null;

  /** Aplica as opções. */
  function settle(s, name) {
    document.documentElement.style.setProperty('--text', s.text);
    audio.setMuted(s.muted);
    if (game) game.camera.shaking = s.shake;
    if (quality && name === 'quality') quality.choose(s.quality);
    if (game && name === 'muted') game.hud.toast(s.muted ? 'Som desligado' : 'Som ligado', 1.2);
  }

  function fail(text) {
    $('broken-text').textContent = text;
    menu.show('broken');
  }

  const seed = Number(new URLSearchParams(location.search).get('seed'));
  if (Number.isInteger(seed) && seed > 0) CONFIG.seed = seed;
  try {
    const work = LUA.World.create(canvas, audio);
    let world = null;
    while (!world) {
      const end = performance.now() + SLICE;
      let step;
      do step = work.next(); while (!step.done && !step.value[2] && performance.now() < end);
      if (step.done) {
        world = step.value;
        break;
      }
      performance.mark(step.value[1]);
      $('progress').firstElementChild.style.transform = `scaleX(${step.value[0]})`;
      $('progress-text').textContent = step.value[1];
      await new Promise(requestAnimationFrame); // só um quadro: o navegador pinta a barra e o trabalho continua
    }
    quality = new Quality(world.renderer);
    quality.choose(menu.settings.quality);
    game = new LUA.Game({ world, input: new LUA.Input(canvas), audio, hud: new LUA.Hud(), menu });
    settle(menu.settings);
  } catch (err) {
    console.error(err);
    fail(/WebGL2/.test(err.message) ? LUA.text.noWebgl : 'Algo quebrou ao montar a Lua: ' + err.message);
    return;
  }

  // ---- botões
  const press = (id, act) => {
    $(id).onclick = () => {
      audio.start();
      audio.play('ui');
      act();
    };
  };
  press('start', () => game.begin());
  press('start-landed', () => game.begin({ landed: true }));
  press('resume-save', () => game.begin({ saved: true }));
  press('resume', () => game.pause(false));
  press('restart', () => {
    audio.pause(false);
    game.begin();
  });
  press('quit', () => {
    audio.pause(false);
    game.home();
  });
  $('flag-file').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      game.design = LUA.customFlag(await createImageBitmap(file));
      game.hud.flagChoice(LUA.flagDesigns[game.design]);
    } catch {
      e.target.value = '';
    }
  };
  addEventListener('resize', () => quality.apply());
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    game.stopped = true;
    fail('A placa de vídeo reiniciou. Recarregue a página: a missão gravada continua lá.');
  });

  // ---- laço
  let last = performance.now(), still = 0;

  /** Um quadro. Em pausa a imagem não muda, então só se redesenha de vez em quando. */
  function frame(now) {
    if (game.stopped) return;
    requestAnimationFrame(frame);
    const gap = Math.max(0, (now - last) / 1000);
    last = now;
    if (game.manual) return; // os testes andam com o relógio na mão
    game.update(Math.min(gap, LONGEST));
    still = game.paused ? still + 1 : 0;
    if (still > 2 && still % 20) return;
    game.draw();
    quality.measure(gap);
  }

  window.game = game;
  requestAnimationFrame(frame);
})();
