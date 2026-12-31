import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createServer } from 'vite';

// Prueba opcional con Chrome o Chromium instalado.
const candidates = [process.env.CHROME_BIN,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const browser = candidates.find(path => path && existsSync(path));
if (!browser) throw new Error('Define CHROME_BIN con la ruta de Chrome o Chromium.');
const profile = await mkdtemp(join(tmpdir(), 'max-tareas-browser-'));
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let processHandle;
let socket;
try {
  await server.listen();
  const address = server.httpServer.address();
  const origin = 'http://127.0.0.1:' + address.port;
  processHandle = spawn(browser, ['--headless', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true });
  const endpoint = await new Promise((resolveEndpoint, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome no inició a tiempo.')), 20000);
    processHandle.stderr.on('data', chunk => {
      const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timeout); resolveEndpoint(match[1]); }
    });
    processHandle.on('error', error => { clearTimeout(timeout); reject(error); });
    processHandle.on('exit', code => { clearTimeout(timeout); reject(new Error('Chrome terminó: ' + code)); });
  });
  const debugOrigin = endpoint.replace(/^ws:/, 'http:').split('/devtools/')[0];
  const target = await (await fetch(debugOrigin + '/json/new?about:blank', { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => { socket.onopen = resolveOpen; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const events = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id);
      if (item) { pending.delete(message.id); message.error ? item.reject(message.error) : item.resolve(message.result); }
    } else if (events.has(message.method)) {
      events.get(message.method)(message.params);
      events.delete(message.method);
    }
  };
  const call = (method, params = {}) => new Promise((resolveCall, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve: resolveCall, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  await call('Page.enable');
  const loaded = new Promise(resolveLoaded => events.set('Page.loadEventFired', resolveLoaded));
  await call('Page.navigate', { url: origin });
  await loaded;
  const result = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const legacy = {session: {uid: 'personal', email: 'test@example.com', verifiedAt: 123},
      server: {tasks: [{id: 't1', title: 'Nota privada'}], projects: [], options: []},
      etag: null, operations: [], revision: 0};
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('max-tareas-private', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('state');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('state', 'readwrite');
        tx.objectStore('state').put(legacy, 'personal');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    const first = await import('/src/data/privateDatabase.ts');
    const second = await import('/src/data/privateDatabase.ts?tab=2');
    check((await first.readPrivateState()).server.tasks[0].title === 'Nota privada', 'Migración');
    await Promise.all(Array.from({length: 8}, (_, i) =>
      (i % 2 ? first : second).changePrivateState(s => { s.revision++; })));
    check((await first.readPrivateState()).revision === 8, 'Cambios simultáneos');
    const stored = await new Promise((resolve, reject) => {
      const req = indexedDB.open('max-tareas-private', 2);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['state', 'keys'], 'readonly');
        const state = tx.objectStore('state').get('personal');
        const key = tx.objectStore('keys').get('state-key');
        tx.oncomplete = () => { db.close(); resolve({state: state.result, key: key.result}); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    check(stored.state.format === 2 && !('server' in stored.state), 'Registro cifrado');
    check(stored.key.extractable === false, 'Clave no exportable');
    return 'Migración, cifrado y concurrencia correctos';
  })()` });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Falló la prueba del navegador.');
  console.log(result.result.value);
} finally {
  socket?.close();
  if (processHandle && processHandle.exitCode === null) {
    const exited = new Promise(resolveExit => processHandle.once('exit', resolveExit));
    processHandle.kill();
    await exited;
  }
  await server.close();
  if (dirname(resolve(profile)) === resolve(tmpdir()) && profile.includes('max-tareas-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
