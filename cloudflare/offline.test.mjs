import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDb } from './local.mjs';
import { handleOfflineOperation } from './api.mjs';

test('cola offline: creación idempotente, conflictos y recuperación explícita', async () => {
  const db = createLocalDb(':memory:');
  await db.prepare('DELETE FROM records').run();
  const call = (op, origin = 'http://localhost') => handleOfflineOperation(new Request('http://localhost/api/offline-operation', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(op),
  }), db, 'test@example.com');
  const put = { method: 'PUT', kind: 'tasks', id: 't1', data: { title: 'Uno', done: false }, base: null };
  try {
    assert.equal((await call(put, 'https://otro.example')).status, 403);
    assert.equal((await call(put)).status, 200);
    assert.equal((await call(put)).status, 200);
    const patch = { method: 'PATCH', kind: 'tasks', id: 't1', base: { id: 't1', title: 'Uno', done: false },
      data: { title: 'Dos' } };
    assert.equal((await call(patch)).status, 200);
    assert.equal((await call(patch)).status, 200);
    assert.equal((await call({ ...patch, data: { title: 'Tres' } })).status, 409);
    assert.equal((await call({ ...patch, data: { title: 'Tres' }, overwrite: true })).status, 200);
    assert.equal((await call({ method: 'DELETE', kind: 'tasks', id: 't1', base: patch.base })).status, 409);
    assert.equal((await call({ method: 'DELETE', kind: 'tasks', id: 't1', base: patch.base, overwrite: true })).status, 200);
    assert.equal((await call({ ...patch, overwrite: true })).status, 200);
    const row = await db.prepare("SELECT data FROM records WHERE kind = 'tasks' AND id = 't1'").first();
    assert.equal(JSON.parse(row.data).title, 'Dos');
  } finally { db.close(); }
});

test('borrar proyecto pendiente limpia referencias solo si coincide la versión', async () => {
  const db = createLocalDb(':memory:');
  await db.prepare('DELETE FROM records').run();
  await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind('projects', 'p1', '{"name":"Proyecto"}').run();
  await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind('tasks', 't1', '{"title":"Tarea","projectId":"p1"}').run();
  const call = base => handleOfflineOperation(new Request('http://localhost/api/offline-operation', {
    method: 'POST', headers: { Origin: 'http://localhost' },
    body: JSON.stringify({ method: 'DELETE', kind: 'projects', id: 'p1', base }),
  }), db, 'test');
  try {
    assert.equal((await call({ id: 'p1', name: 'Anterior' })).status, 409);
    assert.equal((await call({ id: 'p1', name: 'Proyecto' })).status, 200);
    const task = await db.prepare("SELECT data FROM records WHERE kind = 'tasks' AND id = 't1'").first();
    assert.equal(JSON.parse(task.data).projectId, '');
  } finally { db.close(); }
});

test('cola offline: ignora el orden de las claves al comparar versiones', async () => {
  const db = createLocalDb(':memory:');
  await db.prepare('DELETE FROM records').run();
  await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)')
    .bind('tasks', 't1', JSON.stringify({ title: 'Tarea', steps: [{ done: false, title: 'Paso' }] }))
    .run();
  const res = await handleOfflineOperation(new Request('http://localhost/api/offline-operation', {
    method: 'POST',
    headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: 'PATCH',
      kind: 'tasks',
      id: 't1',
      base: { id: 't1', title: 'Tarea', steps: [{ title: 'Paso', done: false }] },
      data: { title: 'Tarea editada', steps: [{ title: 'Paso', done: true }] },
    }),
  }), db, 'test@example.com');
  try {
    assert.equal(res.status, 200);
    const row = await db.prepare("SELECT data FROM records WHERE kind = 'tasks' AND id = 't1'").first();
    assert.equal(JSON.parse(row.data).title, 'Tarea editada');
  } finally { db.close(); }
});
