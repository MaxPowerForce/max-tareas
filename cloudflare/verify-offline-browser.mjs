// Prueba de integración con Chrome y datos locales. Ejecutar después de build:worker.
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { createLocalDb } from './local.mjs';
import { handleApi, handleOfflineOperation } from './api.mjs';

const root = resolve('.cloudflare/output/v1/workers/default/assets');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = await mkdtemp(join(tmpdir(), 'max-tareas-browser-'));
const db = createLocalDb(':memory:');
await db.prepare('DELETE FROM records').run();
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + req.headers.host);
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(url, { method: req.method, headers: req.headers,
        ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) });
      const response = url.pathname === '/api/offline-operation'
        ? await handleOfflineOperation(request, db, 'test@example.com')
        : await handleApi(request, db, 'test@example.com');
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer())); return;
    }
    const file = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
const listen = port => new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
const stop = () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });
let browser, socket, port, sequence = 0;
const pending = new Map();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const result = await fn(); if (result) return result; } catch {} await delay(200); }
  throw new Error('Tiempo agotado: ' + label);
}
function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
}
try {
  await listen(0); port = server.address().port;
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let diagnostics = '';
  browser.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-2000); });
  browser.on('error', error => { diagnostics += error.message; });
  let active;
  try { active = await until(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n'), 'Chrome'); }
  catch { throw new Error('Chrome no inició: ' + diagnostics + ' código ' + browser.exitCode); }
  const targets = await (await fetch('http://127.0.0.1:' + active[0] + '/json')).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data), task = pending.get(message.id);
    if (task) { pending.delete(message.id); message.error ? task.reject(message.error) : task.resolve(message.result); }
  };
  await command('Page.enable'); await command('Runtime.enable'); await command('Network.enable');
  await command('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' });
  await until(() => evaluate("navigator.serviceWorker?.controller && !!document.querySelector('input[placeholder^=\"Añadir\"]')"), 'interfaz preparada');
  await stop();
  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await command('Page.reload');
  await until(() => evaluate("!!document.querySelector('input[placeholder^=\"Añadir\"]')"), 'recarga sin conexión');
  await evaluate(`(() => {
    const input = document.querySelector('input[placeholder^="Añadir"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Prueba offline');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evaluate("document.querySelector('input[placeholder^=\"Añadir\"]').form.requestSubmit()");
  await until(() => evaluate("document.body.innerText.includes('Prueba offline')"), 'tarea local');
  await listen(port);
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await until(async () => {
    const r = await db.prepare("SELECT count(*) AS n FROM records WHERE kind='tasks' AND json_extract(data, '$.title')='Prueba offline'").first();
    return r.n === 1;
  }, 'envío automático');
  console.log('Correcto: recarga sin conexión, creación local y envío automático a D1 local.');
} finally {
  socket?.close(); browser?.kill();
  if (server.listening) await stop();
  db.close();
  // Solo se elimina el perfil temporal que esta prueba acaba de crear.
  if (resolve(profile).startsWith(resolve(tmpdir()) + sep + 'max-tareas-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
