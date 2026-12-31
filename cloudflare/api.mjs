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
export async function handleApi(request, db, email, expectedData = undefined) {
  if (!email || !db) return json({ error: 'Acceso denegado.' }, 403);
  const url = new URL(request.url);
  if (url.pathname === '/api/session' && request.method === 'GET') return json({ uid: 'personal', email });
  if (url.pathname === '/api/snapshot' && request.method === 'GET') {
    const versionQuery = 'SELECT token FROM snapshot_version WHERE id = 1';
    const etagFor = (token) => `"snapshot-v1-${token}"`;
    const conditional = request.headers.get('If-None-Match');
    if (conditional) {
      const version = await db.prepare(versionQuery).first();
      if (version && conditional === etagFor(version.token)) {
        return new Response(null, { status: 304, headers: { ETag: conditional, 'Cache-Control': 'no-store' } });
      }
    }
    // D1 ejecuta el lote en una transacción para que versión y datos coincidan.
    const [version, records] = await db.batch([
      db.prepare(versionQuery),
      db.prepare("SELECT kind, id, data FROM records WHERE kind IN ('tasks','projects','options')"),
    ]);
    if (!version.results[0]) throw new Error('Falta la versión de los datos.');
    const snapshot = { tasks: [], projects: [], options: [] };
    for (const row of records.results) snapshot[row.kind].push({ ...JSON.parse(row.data), id: row.id });
    const response = json(snapshot);
    response.headers.set('ETag', etagFor(version.results[0].token));
    return response;
  }
  const match = url.pathname.match(/^\/api\/records\/(tasks|projects|options)\/([a-zA-Z0-9_-]{1,128})$/);
  if (!match) return json({ error: 'Ruta desconocida.' }, 404);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403);
  const [, kind, id] = match;
  if (request.method === 'DELETE') {
    const statements = [];
    const guard = expectedData === undefined ? '' : ' AND EXISTS (SELECT 1 FROM records WHERE kind = ? AND id = ? AND data = ?)';
    const guardArgs = expectedData === undefined ? [] : [kind, id, expectedData];
    if (kind === 'projects') statements.push(db.prepare(
      "UPDATE records SET data = json_set(data, '$.projectId', '') WHERE kind = 'tasks' AND json_extract(data, '$.projectId') = ?" + guard,
    ).bind(id, ...guardArgs));
    if (kind === 'options') {
      for (const field of ['categoryId', 'placeId']) statements.push(db.prepare(
        `UPDATE records SET data = json_set(data, '$.${field}', '') WHERE kind = 'tasks' AND json_extract(data, '$.${field}') = ?` + guard,
      ).bind(id, ...guardArgs));
    }
    statements.push(db.prepare('DELETE FROM records WHERE kind = ? AND id = ?' + (expectedData === undefined ? '' : ' AND data = ?'))
      .bind(kind, id, ...(expectedData === undefined ? [] : [expectedData])));
    const results = await db.batch(statements);
    if (expectedData !== undefined && !results.at(-1).meta.changes) return json({ error: 'Conflicto de cambios.' }, 409);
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
    const result = await db.prepare('UPDATE records SET data = json_patch(data, ?) WHERE kind = ? AND id = ?' +
      (expectedData === undefined ? '' : ' AND data = ?'))
      .bind(JSON.stringify(stored), kind, id, ...(expectedData === undefined ? [] : [expectedData])).run();
    if (!result.meta.changes) return json({ error: 'Registro inexistente o modificado.' }, expectedData === undefined ? 404 : 409);
  }
  return json({ ok: true });
}

function equal(a, b) {
  const left = a ?? null;
  const right = b ?? null;
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) {
    return left.length === right.length && left.every((item, i) => equal(item, right[i]));
  }
  const keysA = Object.keys(left);
  const keysB = Object.keys(right);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
}
const comparable = (row) => Object.fromEntries(Object.entries(row || {}).filter(([k]) => !['id', 'updatedAt'].includes(k)));

// Las operaciones pendientes se comparan con la versión que vio el dispositivo.
export async function handleOfflineOperation(request, db, email) {
  const url = new URL(request.url);
  if (!email || !db || request.method !== 'POST' || request.headers.get('Origin') !== url.origin) {
    return json({ error: 'Acceso denegado.' }, 403);
  }
  const text = await request.text();
  if (text.length > 450000) return json({ error: 'Datos demasiado grandes.' }, 413);
  let op;
  try { op = JSON.parse(text); } catch { return json({ error: 'JSON incorrecto.' }, 400); }
  if (!op || !['PUT', 'PATCH', 'DELETE'].includes(op.method) || !Object.hasOwn(fields, op.kind) ||
      typeof op.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(op.id) ||
      (op.method !== 'DELETE' && (!op.data || Array.isArray(op.data) || typeof op.data !== 'object')) ||
      (op.base !== null && (!op.base || typeof op.base !== 'object' || Array.isArray(op.base)))) {
    return json({ error: 'Operación incorrecta.' }, 400);
  }
  const row = await db.prepare('SELECT data FROM records WHERE kind = ? AND id = ?').bind(op.kind, op.id).first();
  const current = row ? JSON.parse(row.data) : null;
  let method = op.method;
  let data = op.data;
  if (op.method === 'PUT' && current) {
    const desired = comparable(op.data);
    if (equal(comparable(current), desired)) return json({ ok: true });
    if (!op.overwrite) return json({ error: 'Conflicto de cambios.' }, 409);
    method = 'PATCH';
  }
  if (op.method === 'DELETE' && !current) return json({ ok: true });
  if (op.method === 'PATCH' && !current) {
    if (!op.overwrite || !op.base) return json({ error: 'Registro eliminado.' }, 409);
    method = 'PUT';
    data = Object.fromEntries(Object.entries({ ...op.base, ...op.data }).filter(([k]) => fields[op.kind].has(k)));
  }
  if (current && !op.overwrite) {
    const base = comparable(op.base);
    if (op.method === 'PATCH') {
      const keys = Object.keys(op.data);
      if (keys.every(k => equal(current[k], op.data[k]))) return json({ ok: true });
      if (keys.some(k => !equal(current[k], base[k]) && !equal(current[k], op.data[k]))) {
        return json({ error: 'Conflicto de cambios.' }, 409);
      }
    } else {
      const keys = new Set([...Object.keys(comparable(current)), ...Object.keys(base)]);
      if ([...keys].some(k => !equal(current[k], base[k]))) return json({ error: 'Conflicto de cambios.' }, 409);
    }
  }
  const target = new Request(url.origin + '/api/records/' + op.kind + '/' + op.id, {
    method, headers: { Origin: url.origin, 'Content-Type': 'application/json' },
    ...(method === 'DELETE' ? {} : { body: JSON.stringify(data) }),
  });
  return handleApi(target, db, email, current ? row.data : undefined);
}

function taskOrderKey(task) {
  if (typeof task.order === 'number' && Number.isFinite(task.order)) return task.order;
  const parsed = typeof task.createdAt === 'string' ? Date.parse(task.createdAt) : 0;
  return Number.isFinite(parsed) ? -parsed : 0;
}

// Endpoints mínimos para los widgets nativos de Android (protegidos por Cloudflare Access).
export async function handleWidgetApi(request, db, identity) {
  if (!identity || !db) return json({ error: 'Acceso denegado.' }, 403);
  const url = new URL(request.url);
  if (url.pathname === '/api/widget/myday' && request.method === 'GET') {
    const records = await db.prepare("SELECT id, data FROM records WHERE kind = 'tasks'").all();
    const tasks = records.results
      .map((row) => ({ id: row.id, ...JSON.parse(row.data) }))
      .filter((t) => !t.done && Boolean(t.myDay))
      .sort((a, b) => taskOrderKey(a) - taskOrderKey(b))
      .map((t) => ({ id: t.id, title: typeof t.title === 'string' ? t.title : '' }));
    return json({ tasks });
  }
  if (url.pathname === '/api/widget/quick-add' && request.method === 'POST') {
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
      return json({ error: 'Formato incorrecto.' }, 415);
    }
    const text = await request.text();
    if (text.length > 20000) return json({ error: 'Datos demasiado grandes.' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'JSON incorrecto.' }, 400); }
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 10000) return json({ error: 'Escribe un título válido.' }, 400);
    const now = new Date();
    const id = crypto.randomUUID();
    const data = {
      title,
      projectId: '',
      categoryId: '',
      placeId: '',
      done: false,
      important: false,
      dueDate: null,
      myDay: null,
      notes: '',
      steps: [],
      createdAt: now.toISOString(),
      order: -now.getTime(),
      updatedAt: now.toISOString(),
    };
    await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)')
      .bind('tasks', id, JSON.stringify(data)).run();
    return json({ ok: true, id, title }, 201);
  }
  return json({ error: 'Ruta desconocida.' }, 404);
}
