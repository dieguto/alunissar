// PROTOTYPE - NOT FOR PRODUCTION
// Folha de contato: vários quadros da vitrine em uma imagem só, para conferir animação sem abrir janela.
// node tools/sheet.mjs <saida.png> --query "src=...&model=astronaut" --views "anim:'walk',t:0;;anim:'walk',t:0.2"
// [--cell 320x320] [--cols 6]
// Cada item de --views é o miolo de um objeto passado a view(); o texto dele vira a legenda.
import { openPage } from './browser.mjs';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]);
}
const [w, h] = (opt.cell || '320x320').split('x').map(Number);
const views = opt.views.split(';;').filter(Boolean);
const cols = Math.min(+(opt.cols || 6), views.length);
const page = await openPage({ page: opt.page || 'dev/modelo.html', query: opt.query, width: w, height: h });
try {
  await page.until('window.ready', 60000);
  const cells = [];
  for (const v of views) {
    await page.eval(`view({${v}})`);
    await page.sleep(60);
    const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
    cells.push(`<figure><img src="data:image/jpeg;base64,${r.data}"><figcaption>${v}</figcaption></figure>`);
  }
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: w * cols,
    height: h * Math.ceil(views.length / cols),
    deviceScaleFactor: 1,
    mobile: false,
  });
  const style = `<style>
    body { margin: 0; display: grid; grid-template-columns: repeat(${cols}, ${w}px); overflow: hidden; }
    figure { margin: 0; position: relative; height: ${h}px; }
    img { display: block; }
    figcaption { position: absolute; left: 4px; bottom: 3px; font: 11px sans-serif; color: #fff; text-shadow: 0 0 3px #000; }
  </style>`;
  await page.eval(`document.body.innerHTML = ${JSON.stringify(style + cells.join(''))};
    Promise.all([...document.images].map(i => i.decode())).then(() => null)`);
  await page.sleep(80);
  await page.shot(rest[0]);
} catch (err) {
  console.error(String(err));
  process.exitCode = 1;
}
for (const line of page.logs.slice(-20)) console.log(line);
if (page.errors.length) process.exitCode = 1;
await page.close();
