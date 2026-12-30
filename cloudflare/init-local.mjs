// Inicializa únicamente el simulador D1 de Vite en localhost.
import { readFile } from 'node:fs/promises';
const port = process.argv[2] || '4173';
if (!/^\d{1,5}$/.test(port)) throw new Error('Puerto incorrecto.');
const endpoint = `http://127.0.0.1:${port}/cdn-cgi/local/explorer/api/d1/database/00000000-0000-0000-0000-000000000000/raw`;
async function query(sql) {
  const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) });
  const result = await res.json();
  if (!res.ok || !result.success || result.result?.some((r) => !r.success)) throw new Error('Falló la consulta D1 local.');
}
for (const file of ['schema.sql', 'snapshot-version.sql']) {
  const schema = await readFile(new URL(`./${file}`, import.meta.url), 'utf8');
  // Conserva los puntos y coma dentro de los disparadores SQLite.
  for (const sql of schema.split(/;(?=\s*(?:CREATE\b|INSERT\b|$))/i).map((s) => s.trim()).filter(Boolean)) await query(sql);
}
await query(`INSERT OR IGNORE INTO records (kind, id, data) VALUES
  ('tasks', 'demo-worker', '{"title":"Tarea de prueba D1","done":false,"createdAt":"2026-12-27T12:00:00.000Z"}')`);
console.log('D1 local preparado con una tarea de ejemplo.');
