// Adaptador D1 para el núcleo bidireccional existente.
const key = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
export function createD1Store(db) {
  const options = new Map(), projects = new Map(), pending = new Map();
  const get = async (kind) => (await db.prepare('SELECT id, data FROM records WHERE kind = ?').bind(kind).all())
    .results.map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  const put = (kind, id, data) => db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)')
    .bind(kind, id, JSON.stringify(data)).run();
  const remove = (kind, id) => db.prepare('DELETE FROM records WHERE kind = ? AND id = ?').bind(kind, id).run();
  const ensure = async (kind, name) => {
    if (!name) return '';
    const map = kind === 'projects' ? projects : options;
    const k = kind === 'projects' ? key(name) : `${kind}|${key(name)}`;
    if (map.has(k)) return map.get(k);
    const pendingKey = `${kind}:${k}`;
    if (!pending.has(pendingKey)) {
      const id = crypto.randomUUID();
      const data = kind === 'projects' ? { name: name.trim() } : {
        kind: kind === 'category' ? 'category' : 'place', name: name.trim(), color: 0xffc8e6c9,
      };
      const creation = put(kind === 'projects' ? kind : 'options', id, { ...data, createdAt: new Date().toISOString() })
        .then(() => { map.set(k, id); return id; }).finally(() => pending.delete(pendingKey));
      pending.set(pendingKey, creation);
    }
    return pending.get(pendingKey);
  };
  const patchTask = async (patch, today) => {
    const data = {};
    for (const field of ['title', 'done', 'important']) if (field in patch) data[field] = patch[field];
    if ('myDay' in patch) data.myDay = patch.myDay ? today : null;
    if ('category' in patch) data.categoryId = await ensure('category', patch.category);
    if ('place' in patch) data.placeId = await ensure('place', patch.place);
    if ('project' in patch) data.projectId = await ensure('projects', patch.project);
    return data;
  };
  return {
    async loadAll() {
      const [tasks, ps, os, states] = await Promise.all(['tasks', 'projects', 'options', 'syncState'].map(get));
      options.clear(); projects.clear();
      for (const p of ps) projects.set(key(p.name), p.id);
      for (const o of os) options.set(`${o.kind}|${key(o.name)}`, o.id);
      return {
        tasks: tasks.map((t) => ({ ...t, createdAt: Date.parse(t.createdAt) || 0,
          updatedAt: Date.parse(t.updatedAt) || null })),
        state: states.map((s) => ({ pageId: s.id, taskId: s.taskId, base: s.base ?? null })),
        maps: { optionName: new Map(os.map((o) => [o.id, o.name])), projectName: new Map(ps.map((p) => [p.id, p.name])) },
      };
    },
    async updateTask(id, patch, today) {
      const data = { ...await patchTask(patch, today), updatedAt: new Date().toISOString() };
      const result = await db.prepare("UPDATE records SET data = json_patch(data, ?) WHERE kind = 'tasks' AND id = ?")
        .bind(JSON.stringify(data), id).run();
      if (!result.meta.changes) throw new Error('Tarea inexistente.');
    },
    async addTask(page, today) {
      const id = crypto.randomUUID();
      await put('tasks', id, {
        ...await patchTask(page, today), dueDate: null, notes: '', steps: [],
        createdAt: new Date(Number.isFinite(page.createdTime) ? page.createdTime : Date.now()).toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return id;
    },
    deleteTask: (id) => remove('tasks', id),
    setState: (id, taskId, base) => db.prepare(
      'INSERT INTO records (kind, id, data) VALUES (?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data',
    ).bind('syncState', id, JSON.stringify({ taskId, base })).run(),
    deleteState: (id) => remove('syncState', id),
  };
}
