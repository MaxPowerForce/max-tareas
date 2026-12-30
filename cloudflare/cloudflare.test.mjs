import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDb } from './local.mjs';
import { handleApi } from './api.mjs';
import { authenticate } from './auth.mjs';
import { createD1Store } from './sync-store.mjs';
import worker from './worker.mjs';
import { runSync } from '../tools/notion-sync/core.mjs';
import { checkNotion } from './notion-check.mjs';

const request = (path, method = 'GET', body, origin = 'http://localhost') => new Request('http://localhost' + path, {
  method, headers: { Origin: origin, 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

test('la versión evita lecturas completas y cambia solo con datos visibles', async () => {
  const db = createLocalDb(':memory:');
  try {
    const snapshot = (etag) => handleApi(new Request('http://localhost/api/snapshot', {
      headers: etag ? { 'If-None-Match': etag } : {},
    }), db, 'test@example.com');
    const initial = await snapshot();
    const tag = initial.headers.get('ETag');
    assert.ok(tag);
    assert.equal((await snapshot(tag)).status, 304);
    const store = createD1Store(db);
    await store.setState('page-test', 'task-test', {});
    assert.equal((await snapshot(tag)).status, 304);
    const id = await store.addTask({ title: 'Prueba', done: false }, '2026-12-27');
    const changed = await snapshot(tag);
    assert.equal(changed.status, 200);
    const next = changed.headers.get('ETag');
    assert.notEqual(next, tag);
    await store.updateTask(id, { done: true }, '2026-12-27');
    const updated = await snapshot(next);
    assert.equal(updated.status, 200);
    await store.deleteTask(id);
    assert.equal((await snapshot(updated.headers.get('ETag'))).status, 200);
  } finally { db.close(); }
});

test('API privada: creación, edición, validación y borrado de referencias', async () => {
  const db = createLocalDb(':memory:');
  try {
    const call = (path, method, data, origin) => handleApi(request(path, method, data, origin), db, 'test@example.com');
    assert.equal((await handleApi(request('/api/snapshot'), db, null)).status, 403);
    assert.equal((await call('/api/records/tasks/t1', 'PUT', { title: 'Prueba', projectId: 'p1' }, 'https://otro.example')).status, 403);
    assert.equal((await call('/api/records/tasks/t1', 'PUT', { title: 'Prueba', projectId: 'p1' })).status, 200);
    assert.equal((await call('/api/records/tasks/t1', 'PUT', { title: 'Duplicada' })).status, 409);
    assert.equal((await call('/api/records/tasks/t1', 'PATCH', { done: 'sí' })).status, 400);
    assert.equal((await call('/api/records/tasks/t1', 'PATCH', { done: true })).status, 200);
    assert.equal((await call('/api/records/projects/p1', 'PUT', { name: 'Proyecto' })).status, 200);
    assert.equal((await call('/api/records/projects/p1', 'DELETE')).status, 200);
    const snapshot = await (await call('/api/snapshot')).json();
    assert.equal(snapshot.tasks.find((t) => t.id === 't1').done, true);
    assert.equal(snapshot.tasks.find((t) => t.id === 't1').projectId, '');
    assert.equal(snapshot.projects.some((p) => p.id === 'p1'), false);
  } finally { db.close(); }
});

test('sincronizador D1 conserva vínculos y reutiliza proyectos y categorías', async () => {
  const db = createLocalDb(':memory:');
  try {
    const store = createD1Store(db);
    const initial = await store.loadAll();
    const page = { title: 'Nueva', done: false, category: 'Trabajo', project: 'Casa', createdTime: Date.now() };
    const ids = await Promise.all([store.addTask(page, '2026-12-27'), store.addTask(page, '2026-12-27')]);
    await store.setState('page1', ids[0], { title: 'Nueva' });
    await store.updateTask(ids[0], { done: true }, '2026-12-27');
    const result = await store.loadAll();
    assert.equal(result.tasks.length, initial.tasks.length + 2);
    assert.equal(result.tasks.find((t) => t.id === ids[0]).done, true);
    assert.equal(result.state[0].taskId, ids[0]);
    assert.equal(result.maps.projectName.size, initial.maps.projectName.size + 1);
    assert.equal(result.maps.optionName.size, initial.maps.optionName.size + 1);
  } finally { db.close(); }
});

test('Access rechaza tokens ausentes, alterados o de otra audiencia', async () => {
  const pair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-key' };
  const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const env = { ACCESS_TEAM_DOMAIN: 'test.cloudflareaccess.com', ACCESS_AUD: 'aud', ACCESS_EMAIL: 'owner@example.com' };
  const claims = { iss: 'https://test.cloudflareaccess.com', aud: ['aud'], email: env.ACCESS_EMAIL, exp: Math.floor(Date.now() / 1000) + 60 };
  const token = async (payload) => {
    const data = enc({ alg: 'RS256', kid: 'test-key' }) + '.' + enc(payload);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(data));
    return data + '.' + Buffer.from(signature).toString('base64url');
  };
  const withToken = (t) => new Request('https://example.com/api/session', { headers: { 'Cf-Access-Jwt-Assertion': t } });
  const keys = async () => Response.json({ keys: [jwk] });
  assert.equal(await authenticate(request('/api/session'), env, keys), null);
  assert.equal(await authenticate(withToken(await token(claims)), env, keys), env.ACCESS_EMAIL);
  assert.equal(await authenticate(withToken(await token({ ...claims, aud: ['other'] })), env, keys), null);
  assert.equal(await authenticate(withToken(await token({ ...claims, email: 'other@example.com' })), env, keys), null);
  assert.equal(await authenticate(withToken(await token({ ...claims, exp: 1 })), env, keys), null);
  const good = await token(claims);
  const parts = good.split('.');
  parts[1] = enc({ ...claims, extra: true });
  assert.equal(await authenticate(withToken(parts.join('.')), env, keys), null);
  assert.equal((await worker.fetch(request('/api/snapshot'), {})).status, 403);
});

test('el núcleo sincroniza con el almacén D1 y conserva el vínculo entre pasadas', async () => {
  const db = createLocalDb(':memory:');
  try {
    const store = createD1Store(db);
    const pages = [{ id: 'page-test', title: 'Tarea de Notion', done: false, createdTime: Date.now() }];
    const notion = {
      enabled: new Set(['title', 'done']),
      listTasks: async () => pages,
      createTask: async (data) => { const id = 'page-' + pages.length; pages.push({ ...data, id }); return id; },
      updateTask: async (id, patch) => Object.assign(pages.find((p) => p.id === id), patch),
      archive: async () => {},
    };
    const args = { notion, store, today: '2026-12-27', log: () => {} };
    const before = await store.loadAll();
    await runSync({ ...args, live: false });
    assert.equal((await store.loadAll()).tasks.length, before.tasks.length);
    await runSync({ ...args, live: true });
    const state = (await store.loadAll()).state.find((s) => s.pageId === 'page-test');
    assert.ok(state);
    pages[0].done = true;
    await runSync({ ...args, live: true });
    assert.equal((await store.loadAll()).tasks.find((t) => t.id === state.taskId).done, true);
  } finally { db.close(); }
});

test('la comprobación de Notion es de solo lectura y exige configuración', async () => {
  assert.equal(await checkNotion({}), null);
  const db = createLocalDb(':memory:');
  try {
    const before = await db.prepare('SELECT * FROM records ORDER BY kind, id').all();
    const noWrite = () => { throw new Error('No debe escribir'); };
    const result = await checkNotion(
      { DB: db, NOTION_TOKEN: 'test', NOTION_DATABASE_ID: 'test' },
      () => ({ listTasks: async () => [], createTask: noWrite, updateTask: noWrite, archive: noWrite }),
    );
    assert.ok(result.createInNotion > 0);
    assert.deepEqual(await db.prepare('SELECT * FROM records ORDER BY kind, id').all(), before);
  } finally { db.close(); }
});
