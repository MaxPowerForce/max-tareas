// Prueba de solo lectura con Notion real y el adaptador D1 en SQLite en memoria.
import { createRequire } from 'node:module';
import { createLocalDb } from './local.mjs';
import { createD1Store } from './sync-store.mjs';
import { createNotionClient } from '../tools/notion-sync/notion.mjs';
import { runSync } from '../tools/notion-sync/core.mjs';
import { PROPS } from '../tools/notion-sync/config.mjs';

const required = ['NOTION_TOKEN', 'NOTION_DATABASE_ID', 'FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_UID'];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Falta el secreto ${name}.`);
    process.exit(1);
  }
}

const require = createRequire(new URL('../tools/notion-sync/package.json', import.meta.url));
const { initializeApp, cert, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const normalize = (value) => {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v)]));
  }
  return value;
};

let app;
let db;
let stage = 'lectura de Firebase';
try {
  app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const root = getFirestore(app).collection('users').doc(process.env.FIREBASE_UID);
  db = createLocalDb(':memory:');
  // El simulador incluye ejemplos. Se eliminan únicamente de esta base en memoria.
  await db.prepare('DELETE FROM records').run();
  const counts = {};
  for (const kind of ['tasks', 'projects', 'options', 'syncState']) {
    const snapshot = await root.collection(kind).get();
    counts[kind] = snapshot.size;
    for (const doc of snapshot.docs) {
      const data = normalize(doc.data());
      if (kind === 'tasks' && doc.updateTime) data.updatedAt = doc.updateTime.toDate().toISOString();
      await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)')
        .bind(kind, doc.id, JSON.stringify(data)).run();
    }
  }
  stage = 'lectura de Notion y comparación';
  const notion = createNotionClient({
    token: process.env.NOTION_TOKEN, databaseId: process.env.NOTION_DATABASE_ID,
    dataSourceId: process.env.NOTION_DATA_SOURCE_ID || undefined, props: PROPS, log: () => {},
  });
  const start = performance.now();
  const result = await runSync({
    notion, store: createD1Store(db), live: false, log: () => {},
    today: new Intl.DateTimeFormat('sv-SE', { timeZone: process.env.TZ_NAME || 'Europe/Madrid' }).format(new Date()),
    maxDeletes: Infinity, maxCreates: Infinity,
  });
  const ops = result.ops;
  console.log(JSON.stringify({
    mode: 'solo lectura', counts, milliseconds: Math.round(performance.now() - start),
    paired: ops.paired, unchanged: ops.unchanged, merges: ops.merges.length,
    createInApp: ops.createInApp.length, createInNotion: ops.createInNotion.length,
    deleteInApp: ops.deleteInApp.length, archiveInNotion: ops.archiveInNotion.length,
    conflicts: ops.conflicts,
  }));
} catch {
  console.error(`No se pudo completar la prueba durante ${stage}. Revisa los secretos y permisos.`);
  process.exitCode = 1;
} finally {
  db?.close();
  if (app) await deleteApp(app);
}
