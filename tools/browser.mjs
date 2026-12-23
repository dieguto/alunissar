// PROTOTYPE - NOT FOR PRODUCTION
// Dirige um Chrome sem janela e sem som pelo protocolo DevTools, só com o que o Node já traz
// (WebSocket e fetch globais). É a base de todo teste visual do jogo: nada abre na tela.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.LUA_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const KEYS = {
  Space: ' ',
  Escape: 'Escape',
  Enter: 'Enter',
  Tab: 'Tab',
  ShiftLeft: 'Shift',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Abre uma página e devolve um controle simples dela.
 * @param {{page: string, query?: string, width?: number, height?: number, scale?: number, software?: boolean}} opt
 */
export async function openPage(opt) {
  const exe = CANDIDATES.find(existsSync);
  if (!exe) throw new Error('nenhum Chrome ou Edge encontrado');
  const width = opt.width || 1280;
  const height = opt.height || 720;
  const profile = mkdtempSync(join(tmpdir(), 'lua-chrome-'));
  const args = [
    '--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist',
    opt.software ? '--use-angle=swiftshader' : '--use-angle=d3d11', 'about:blank',
  ];
  const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise(r => child.once('exit', r));
  const wsUrl = await new Promise((ok, fail) => {
    let text = '';
    const timer = setTimeout(() => fail(new Error('o navegador não respondeu: ' + text.slice(-400))), 60000);
    child.stderr.on('data', d => {
      text += d;
      const m = /DevTools listening on (ws:\S+)/.exec(text);
      if (m) {
        clearTimeout(timer);
        ok(m[1]);
      }
    });
    child.on('exit', code => {
      clearTimeout(timer);
      fail(new Error('o navegador fechou: ' + code));
    });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = fail;
  });
  let id = 0, session;
  const waiting = new Map(), logs = [], errors = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) {
      const { ok, fail } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) fail(new Error(m.error.message)); else ok(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled') {
      const words = m.params.args.map(a => a.value !== undefined ? String(a.value) : a.description || a.type);
      const line = words.join(' ');
      logs.push(`[${m.params.type}] ${line}`);
      if (m.params.type === 'error') errors.push(line);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails, line = (d.exception && d.exception.description) || d.text;
      logs.push(`[uncaught] ${line}`);
      errors.push(line);
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      logs.push(`[log] ${m.params.entry.text}`);
      errors.push(m.params.entry.text);
    }
  };
  // sem conexão não vem resposta: quem espera recebe um erro, em vez de esperar para sempre
  const lost = () => new Error('a conexão com o navegador caiu');
  ws.onclose = () => {
    for (const { fail } of waiting.values()) fail(lost());
    waiting.clear();
  };
  const send = (method, params = {}, sid = session) => new Promise((ok, fail) => {
    if (ws.readyState !== WebSocket.OPEN) {
      fail(lost());
      return;
    }
    const n = ++id;
    waiting.set(n, { ok, fail });
    ws.send(JSON.stringify({ id: n, method, params, ...(sid ? { sessionId: sid } : {}) }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
  session = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable')]);
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: opt.scale || 1, mobile: false }
  );
  const base = /^https?:/.test(opt.page) ? opt.page : pathToFileURL(resolve(opt.page)).href;
  await send('Page.navigate', { url: base + (opt.query ? '?' + opt.query : '') });

  const page = {
    logs, errors, send, sleep,
    /** Avalia uma expressão (ou promessa) na página e devolve o valor. */
    async eval(expression) {
      const r = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      const broken = r.exceptionDetails;
      if (broken) throw new Error(broken.exception && broken.exception.description || broken.text);
      return r.result.value;
    },
    /** Espera a expressão ficar verdadeira. */
    async until(expression, ms = 30000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await page.eval(`!!(${expression})`).catch(() => false)) return true;
        if (errors.length) break;
        await sleep(50);
      }
      const why = errors.length ? 'erro na página' : 'tempo esgotado';
      throw new Error(`${why} esperando: ${expression}\n${logs.slice(-12).join('\n')}`);
    },
    /** Fotografa a página em PNG (ou JPG, pela extensão). */
    async shot(file) {
      const r = await send(
        'Page.captureScreenshot', /\.jpe?g$/.test(file) ? { format: 'jpeg', quality: 88 } : { format: 'png' }
      );
      mkdirSync(dirname(resolve(file)), { recursive: true });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    /** Aperta (`down`) ou solta uma tecla pelo código físico, por exemplo KeyW ou Space. */
    async key(code, down) {
      const key = KEYS[code] || code.replace(/^(Key|Digit)/, '').toLowerCase();
      await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key });
    },
    async close() {
      try { await send('Browser.close', {}, null); } catch { /* já tinha fechado, ou fechou antes de responder */ }
      const stuck = setTimeout(() => child.kill(), 4000);
      await gone;
      clearTimeout(stuck);
      // os netos do Chrome herdam o cano de erro e a conexão: sem soltar os dois, o Node espera por eles para sair
      ws.close();
      child.stderr.destroy();
      child.unref();
      // os processos filhos ainda soltam arquivos depois que o principal sai; com a máquina cheia isso leva segundos
      for (let tries = 0; tries < 50 && existsSync(profile); tries++) {
        await sleep(300);
        try { rmSync(profile, { recursive: true, force: true }); } catch { /* ainda em uso */ }
      }
    },
  };
  return page;
}
