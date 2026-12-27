// Exportación de solo lectura. El archivo resultante contiene datos personales.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

if (!process.env.FIREBASE_SERVICE_ACCOUNT || !process.env.FIREBASE_UID) {
  throw new Error('Faltan FIREBASE_SERVICE_ACCOUNT y FIREBASE_UID en el entorno local.');
}
const require = createRequire(new URL('../tools/notion-sync/package.json', import.meta.url));
const { initializeApp, cert, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
function normalize(value) {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v)]));
  return value;
}
try {
  const root = getFirestore(app).collection('users').doc(process.env.FIREBASE_UID);
  const records = [];
  for (const kind of ['tasks', 'projects', 'options', 'syncState']) {
    const snapshot = await root.collection(kind).get();
    for (const doc of snapshot.docs) {
      const data = normalize(doc.data());
      if (kind === 'tasks' && doc.updateTime) data.updatedAt = doc.updateTime.toDate().toISOString();
      records.push({ kind, id: doc.id, data });
    }
  }
  await mkdir(resolve('.cloudflare-local'), { recursive: true });
  const path = resolve('.cloudflare-local', `firestore-${Date.now()}.json`);
  await writeFile(path, JSON.stringify(records, null, 2), { flag: 'wx', mode: 0o600 });
  console.log(`Exportados ${records.length} registros a ${path}`);
} finally { await deleteApp(app); }
