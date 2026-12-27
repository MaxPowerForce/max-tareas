const fields = {
  tasks: new Set(['title', 'projectId', 'categoryId', 'placeId', 'done', 'important', 'dueDate', 'myDay', 'notes', 'steps', 'createdAt', 'order']),
  projects: new Set(['name', 'createdAt']),
  options: new Set(['kind', 'name', 'color', 'createdAt']),
};
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

function validField(key, value) {
  if (['done', 'important'].includes(key)) return typeof value === 'boolean';
  if (['color', 'order'].includes(key)) return (key === 'order' && value === null) || Number.isFinite(value);
  if (key === 'steps') return Array.isArray(value) && value.length <= 1000 && value.every(
    (s) => s && typeof s.title === 'string' && s.title.length <= 10000 && typeof s.done === 'boolean' &&
      Object.keys(s).every((k) => ['title', 'done'].includes(k)),
  );
  if (key === 'kind') return value === 'category' || value === 'place';
  if (['dueDate', 'myDay'].includes(key) && value === null) return true;
  return typeof value === 'string' && value.length <= (key === 'notes' ? 100000 : 10000);
}

// La identidad se verifica antes de llamar a esta función.
export async function handleApi(request, db, email) {
  if (!email || !db) return json({ error: 'Acceso denegado.' }, 403);
  const url = new URL(request.url);
  if (url.pathname === '/api/session' && request.method === 'GET') return json({ uid: 'personal', email });
  if (url.pathname === '/api/snapshot' && request.method === 'GET') {
    const { results } = await db.prepare("SELECT kind, id, data FROM records WHERE kind IN ('tasks','projects','options')").all();
    const snapshot = { tasks: [], projects: [], options: [] };
    for (const row of results) snapshot[row.kind].push({ ...JSON.parse(row.data), id: row.id });
    return json(snapshot);
  }
  const match = url.pathname.match(/^\/api\/records\/(tasks|projects|options)\/([a-zA-Z0-9_-]{1,128})$/);
  if (!match) return json({ error: 'Ruta desconocida.' }, 404);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403);
  const [, kind, id] = match;
  if (request.method === 'DELETE') {
    const statements = [];
    if (kind === 'projects') statements.push(db.prepare(
      "UPDATE records SET data = json_set(data, '$.projectId', '') WHERE kind = 'tasks' AND json_extract(data, '$.projectId') = ?",
    ).bind(id));
    if (kind === 'options') {
      for (const field of ['categoryId', 'placeId']) statements.push(db.prepare(
        `UPDATE records SET data = json_set(data, '$.${field}', '') WHERE kind = 'tasks' AND json_extract(data, '$.${field}') = ?`,
      ).bind(id));
    }
    statements.push(db.prepare('DELETE FROM records WHERE kind = ? AND id = ?').bind(kind, id));
    await db.batch(statements);
    return json({ ok: true });
  }
  if (!['PUT', 'PATCH'].includes(request.method)) return json({ error: 'Método no permitido.' }, 405);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json({ error: 'Formato incorrecto.' }, 415);
  const body = await request.text();
  if (body.length > 200000) return json({ error: 'Datos demasiado grandes.' }, 413);
  let data;
  try { data = JSON.parse(body); } catch { return json({ error: 'JSON incorrecto.' }, 400); }
  if (!data || Array.isArray(data) || typeof data !== 'object' ||
      !Object.entries(data).every(([k, v]) => fields[kind].has(k) && validField(k, v))) {
    return json({ error: 'Campos incorrectos.' }, 400);
  }
  if (request.method === 'PUT') {
    if (kind === 'tasks' ? typeof data.title !== 'string' :
      typeof data.name !== 'string' || (kind === 'options' && !data.kind)) return json({ error: 'Faltan campos.' }, 400);
    const stored = kind === 'tasks' ? { ...data, updatedAt: new Date().toISOString() } : data;
    const result = await db.prepare('INSERT OR IGNORE INTO records (kind, id, data) VALUES (?, ?, ?)')
      .bind(kind, id, JSON.stringify(stored)).run();
    if (!result.meta.changes) return json({ error: 'El registro ya existe.' }, 409);
  } else {
    // json_patch elimina claves nulas, que los lectores interpretan como valores vacíos.
    const stored = kind === 'tasks' ? { ...data, updatedAt: new Date().toISOString() } : data;
    const result = await db.prepare('UPDATE records SET data = json_patch(data, ?) WHERE kind = ? AND id = ?')
      .bind(JSON.stringify(stored), kind, id).run();
    if (!result.meta.changes) return json({ error: 'Registro inexistente.' }, 404);
  }
  return json({ ok: true });
}
