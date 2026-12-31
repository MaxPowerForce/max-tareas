// Genera el trabajador de servicio solo para las compilaciones de Cloudflare.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.argv[2];
if (!root) throw new Error('Falta el directorio de salida.');
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? walk(join(dir, e.name)) : join(dir, e.name)))).flat();
}
const files = (await walk(root)).filter(f => !['sw.js', '_headers', '_redirects', 'index.html'].includes(f.split(sep).at(-1)));
const hash = createHash('sha256');
for (const file of files.sort()) hash.update(await readFile(file));
hash.update(await readFile(join(root, 'index.html')));
const version = hash.digest('hex').slice(0, 20);
const paths = files.map(f => '/' + relative(root, f).split(sep).join('/'));
const worker = `
const CACHE = 'max-tareas-shell-${version}';
const FILES = ${JSON.stringify(['/', ...paths])};
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async path => {
    const response = await fetch(path, { credentials: 'same-origin', redirect: 'error', cache: 'reload' });
    if (!response.ok || response.type === 'opaque') throw new Error('No se pudo guardar la interfaz.');
    if (path === '/' && !response.headers.get('content-type')?.includes('text/html')) throw new Error('Interfaz incorrecta.');
    await cache.put(path, response);
  }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('max-tareas-shell-') && k !== CACHE);
  for (const key of old.slice(0, Math.max(0, old.length - 1))) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;
  if (event.request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(CACHE)).match('/')));
  } else if (FILES.includes(url.pathname) && url.pathname !== '/') {
    event.respondWith((async () => (await caches.match(url.pathname)) || fetch(event.request))());
  }
});
`;
await writeFile(join(root, 'sw.js'), worker);
