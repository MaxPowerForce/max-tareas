import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDb } from './local.mjs';
import { createD1Store } from './sync-store.mjs';
import { runScheduledSync } from './incremental-sync.mjs';
import { runSync } from '../tools/notion-sync/core.mjs';
import { createNotionClient } from '../tools/notion-sync/notion.mjs';
import { PROPS } from '../tools/notion-sync/config.mjs';

test('punto de control: solapamiento, revisión diaria y recuperación tras fallos', async () => {
  const db = createLocalDb(':memory:');
  const notion = { prepareSync: async () => 'contexto' };
  const day = 86400000, start = 1800000000000;
  const calls = [];
  let failure = false;
  const sync = async (args) => { calls.push(args.since); return { failures: failure ? 1 : 0 }; };
  const run = (time, extra = {}) => runScheduledSync({
    db, notion, store: {}, today: '2026-12-30', live: true, sourceId: 'source', started: time, sync, ...extra,
  });
  try {
    assert.equal((await run(start)).mode, 'full');
    assert.equal((await run(start + 600000)).mode, 'incremental');
    assert.equal(calls[1], new Date(start - 120000).toISOString());
    failure = true;
    await run(start + 1200000);
    failure = false;
    assert.equal((await run(start + 1800000)).mode, 'full');
    assert.equal((await run(start + 1800000 + day)).mode, 'full');
    notion.prepareSync = async () => 'proyectos distintos';
    assert.equal((await run(start + 1800000 + day + 600000)).mode, 'full');
    assert.equal((await run(start + 1800000 + day + 1200000, { sourceId: 'otra' })).mode, 'full');
  } finally { db.close(); }
});

test('incremental conserva cambios de ambos lados y la revisión detecta archivos', async () => {
  const db = createLocalDb(':memory:');
  const store = createD1Store(db);
  await db.prepare('DELETE FROM records').run();
  const pages = new Map([
    ['p1', { id: 'p1', title: 'Uno', done: false }],
    ['p2', { id: 'p2', title: 'Dos', done: false }],
  ]);
  let changed = [], fetched = [], full = 0;
  const notion = {
    enabled: new Set(['title', 'done']),
    listTasks: async () => { full++; return [...pages.values()].map(p => ({ ...p })); },
    listChangedTasks: async () => changed.map(id => ({ ...pages.get(id) })),
    getTask: async id => { fetched.push(id); return pages.get(id) ? { ...pages.get(id) } : null; },
    updateTask: async (id, patch) => Object.assign(pages.get(id), patch),
    createTask: async fields => { pages.set('p3', { id: 'p3', ...fields }); return 'p3'; },
    archive: async id => pages.delete(id),
  };
  const run = (since = null) => runSync({ notion, store, today: '2026-12-30', live: true, since, log: () => {} });
  try {
    await run();
    const state = (await store.loadAll()).state;
    const id1 = state.find(s => s.pageId === 'p1').taskId;
    const id2 = state.find(s => s.pageId === 'p2').taskId;
    await store.updateTask(id1, { done: true }, '2026-12-30');
    pages.get('p2').title = 'Dos editada';
    changed = ['p2'];
    await run('2026-12-30T00:00:00Z');
    assert.deepEqual(fetched, ['p1']);
    assert.equal(full, 1);
    assert.equal(pages.get('p1').done, true);
    assert.equal((await store.loadAll()).tasks.find(t => t.id === id2).title, 'Dos editada');
    pages.delete('p2');
    changed = [];
    await run('2026-12-30T00:00:00Z');
    assert.ok((await store.loadAll()).tasks.find(t => t.id === id2));
    await run();
    assert.equal((await store.loadAll()).tasks.find(t => t.id === id2), undefined);
    await store.deleteTask(id1);
    await run('2026-12-30T00:00:00Z');
    assert.equal(pages.has('p1'), false);
  } finally { db.close(); }
});

test('el adaptador filtra por fecha y pagina todos los cambios', async () => {
  const queries = [];
  const schema = { [PROPS.title]: { type: 'title' }, [PROPS.done]: { type: 'checkbox' } };
  const client = createNotionClient({
    token: 'test', databaseId: 'db', dataSourceId: 'tasks', props: PROPS, writeDelayMs: 0, log: () => {},
    fetchImpl: async (url, options) => {
      if (url.endsWith('/data_sources/tasks')) return Response.json({ properties: schema });
      if (url.endsWith('/data_sources/tasks/query')) {
        const body = JSON.parse(options.body); queries.push(body);
        const id = body.start_cursor ? 'p2' : 'p1';
        return Response.json({ results: [{ object: 'page', id, properties: {
          [PROPS.title]: { title: [{ plain_text: id }] }, [PROPS.done]: { checkbox: false },
        } }], has_more: !body.start_cursor, next_cursor: body.start_cursor ? null : 'next' });
      }
      throw new Error('Ruta inesperada');
    },
  });
  const result = await client.listChangedTasks('2026-12-30T00:00:00Z');
  assert.deepEqual(result.map(p => p.id), ['p1', 'p2']);
  assert.equal(queries.length, 2);
  assert.equal(queries[1].start_cursor, 'next');
  assert.deepEqual(queries[0].filter, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: '2026-12-30T00:00:00Z' } });
});

test('una categoría secundaria de Notion no provoca consultas ni revisión completa', async () => {
  const db = createLocalDb(':memory:');
  try {
    await db.prepare('DELETE FROM records').run();
    const insert = db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)');
    await insert.bind('options', 'o1', JSON.stringify({ kind: 'category', name: 'Segunda' })).run();
    await insert.bind('tasks', 't1', JSON.stringify({ title: 'Tarea', categoryId: 'o1' })).run();
    const store = createD1Store(db);
    await store.setState('p1', 't1', {
      title: 'Tarea', category: 'Primera', categoriesAll: ['Primera', 'Segunda'], placesAll: [],
    });
    const unexpected = async () => { throw new Error('Consulta innecesaria'); };
    const notion = { enabled: new Set(['title', 'category']), listChangedTasks: async () => [],
      getTask: unexpected, listTasks: unexpected };
    const result = await runSync({ notion, store, since: '2026-12-30T00:00:00Z', today: '2026-12-30',
      live: true, log: () => {} });
    assert.equal(result.fullScan, false);
    assert.equal(result.ops.unchanged, 1);
    assert.equal(result.failures, 0);
  } finally { db.close(); }
});
