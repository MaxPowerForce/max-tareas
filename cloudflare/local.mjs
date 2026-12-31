// Simulador local de las operaciones D1 usadas por la API. Nunca se importa en el Worker.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { handleApi, handleOfflineOperation } from './api.mjs';

export function createLocalDb(path = resolve('.cloudflare-local/tasks.sqlite')) {
  mkdirSync(resolve('.cloudflare-local'), { recursive: true });
  const fresh = !existsSync(path);
  const sqlite = new DatabaseSync(path);
  sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('./snapshot-version.sql', import.meta.url), 'utf8'));
  const wrap = (sql, args = []) => ({
    bind: (...values) => wrap(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
    execute: () => /^\s*SELECT\b/i.test(sql)
      ? { results: sqlite.prepare(sql).all(...args) }
      : { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } },
  });
  const db = {
    prepare: (sql) => wrap(sql),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((s) => s.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
    close: () => sqlite.close(),
  };
  if (fresh) {
    const now = new Date().toISOString();
    const insert = sqlite.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)');
    insert.run('projects', 'demo-project', JSON.stringify({ name: 'Proyecto de ejemplo', createdAt: now }));
    insert.run('options', 'demo-category', JSON.stringify({ kind: 'category', name: 'Personal', color: 4291358959, createdAt: now }));
    insert.run('tasks', 'demo-task', JSON.stringify({
      title: 'Probar Cloudflare D1', projectId: 'demo-project', categoryId: 'demo-category', placeId: '',
      done: false, important: false, myDay: null, dueDate: null, notes: '', steps: [], createdAt: now,
    }));
  }
  return db;
}

export function localCloudflare() {
  return {
    name: 'cloudflare-local-sqlite',
    configureServer(server) {
      const db = createLocalDb();
      server.httpServer?.once('close', () => db.close());
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        const host = req.headers.host ?? '';
        if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
          res.statusCode = 403; res.end('Solo acceso local'); return;
        }
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const method = req.method ?? 'GET';
          const request = new Request(`http://${host}${req.url}`, {
            method, headers: req.headers,
            ...(!['GET', 'HEAD'].includes(method) ? { body: Buffer.concat(chunks) } : {}),
          });
          const response = new URL(request.url).pathname === '/api/offline-operation'
            ? await handleOfflineOperation(request, db, 'usuario@localhost')
            : await handleApi(request, db, 'usuario@localhost');
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch { res.statusCode = 500; res.end('Error local'); }
      });
    },
  };
}
