// PROTOTYPE - NOT FOR PRODUCTION
// Fotografa uma página do jogo sem abrir janela.
// node tools/shot.mjs <pagina.html> <saida.png> [--query q] [--size 1280x720] [--until expr] [--wait ms] [--eval
// js]
// Várias fotos na mesma carga: --shots "arquivo.png=js;;outro.png=js" roda cada js antes da foto.
// Imprime o console da página e sai com 1 se houve erro nela.
import { openPage } from './browser.mjs';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]);
}
const [width, height] = (opt.size || '1280x720').split('x').map(Number);
const page = await openPage({ page: rest[0], query: opt.query, width, height, software: opt.software === '1' });
const show = v => {
  if (v !== undefined && v !== null) console.log(typeof v === 'string' ? v : JSON.stringify(v));
};
try {
  await page.until(opt.until || 'window.ready', +(opt.timeout || 60000));
  if (opt.eval) show(await page.eval(opt.eval));
  await page.sleep(+(opt.wait || 200));
  if (rest[1]) await page.shot(rest[1]);
  for (const item of (opt.shots || '').split(';;').filter(Boolean)) {
    const k = item.indexOf('=');
    show(await page.eval(item.slice(k + 1)));
    await page.sleep(+(opt.wait || 200));
    await page.shot(item.slice(0, k));
  }
} catch (err) {
  console.error(String(err));
  process.exitCode = 1;
}
for (const line of page.logs.slice(-40)) console.log(line);
if (page.errors.length) process.exitCode = 1;
await page.close();
