// PROTOTYPE - NOT FOR PRODUCTION
// O ouvido fica com quem joga; aqui se mede o que estraga som: silêncio onde devia haver algo, estouro
// acima de 0 dB e valores inválidos. Tudo renderizado fora do tempo real, sem alto-falante.
import test, { after, before } from 'node:test';
import assert from 'node:assert';
import { openPage } from '../tools/browser.mjs';

let page;
before(async () => {
  page = await openPage({ page: 'dev/som.html', width: 400, height: 300 });
  await page.until('window.ready');
});
after(() => page.close());

/** Renderiza `seconds` de áudio na página, com `code` mexendo no som `a`, e devolve pico e volume médio. */
const render = (seconds, code, music = 0) => page.eval(`(async () => {
  const ctx = new OfflineAudioContext(1, 44100 * ${seconds}, 44100);
  const a = new LUA.Audio({ volume: () => 1, music: () => ${music}, context: () => ctx });
  a.start();
  ${code};
  let peak = 0, sum = 0, bad = 0;
  const wave = (await ctx.startRendering()).getChannelData(0);
  for (const x of wave) {
    if (!Number.isFinite(x)) bad++;
    peak = Math.max(peak, Math.abs(x));
    sum += x * x;
  }
  return { peak, rms: Math.sqrt(sum / wave.length), bad };
})()`);

test('todo efeito soa e nenhum estoura', async () => {
  const names = await page.eval('LUA.Audio.effects');
  const rows = await Promise.all(names.map(n => render(1.2, `a.play('${n}', { strength: 1 })`)));
  names.forEach((n, i) => {
    assert.strictEqual(rows[i].bad, 0, n);
    assert.ok(rows[i].peak > 0.004, `${n} quase mudo: ${rows[i].peak}`);
    assert.ok(rows[i].peak <= 1, `${n} estoura: ${rows[i].peak.toFixed(2)}`);
  });
  console.log('  ' + names.map((n, i) => `${n} ${rows[i].peak.toFixed(2)}`).join(' · '));
});
test('cada modo tem o seu fundo e o motor cresce com a potência', async () => {
  const at = o => render(2, `a.update(0.02, ${JSON.stringify(o)})`);
  const [walk, robot, idle, full, title] = await Promise.all([
    at({ mode: 'walk' }), at({ mode: 'robot', robotSpeed: 4 }), at({ mode: 'flight', throttle: 0.15 }),
    at({ mode: 'flight', throttle: 1, rcs: 1 }), at({ mode: 'title' }),
  ]);
  assert.ok(walk.rms > 0.001 && robot.rms > 0.001);
  assert.ok(full.rms > idle.rms * 1.8, `${idle.rms} -> ${full.rms}`);
  assert.ok(full.peak <= 1);
  assert.ok(title.rms < 0.001);
});
test('a música e a voz do rádio soam sem estourar', async () => {
  const [music, voice] = await Promise.all([
    render(9, `a.update(0.02, { mode: 'title' })`, 1),
    render(4, `a.voice('Pouso confirmado, parabéns!')`),
  ]);
  assert.ok(music.rms > 0.002 && music.peak < 0.8, JSON.stringify(music));
  assert.ok(voice.rms > 0.002 && voice.peak < 0.8, JSON.stringify(voice));
});
