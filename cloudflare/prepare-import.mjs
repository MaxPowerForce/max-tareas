// Genera SQL a partir de una exportación local. No conecta con Cloudflare.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

if (!process.argv[2]) throw new Error('Indica el archivo JSON exportado.');
const records = JSON.parse(await readFile(process.argv[2], 'utf8'));
if (!Array.isArray(records)) throw new Error('Formato de exportación incorrecto.');
const quote = (value) => "'" + value.replace(/'/g, "''") + "'";
const sql = records.map(({ kind, id, data }) => {
  if (!['tasks', 'projects', 'options', 'syncState'].includes(kind) || typeof id !== 'string' ||
      !id || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Registro incorrecto.');
  return `INSERT INTO records (kind, id, data) VALUES (${quote(kind)}, ${quote(id)}, ${quote(JSON.stringify(data))});`;
}).join('\n');
const path = resolve('.cloudflare-local', `import-${Date.now()}.sql`);
await writeFile(path, sql + '\n', { flag: 'wx', mode: 0o600 });
console.log(`SQL preparado en ${path}. Revisa el destino antes de importarlo.`);
