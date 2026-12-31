import type { OfflineState } from './offlineStore';

type EncryptedState = {
  format: 2;
  version: string;
  iv: ArrayBuffer;
  ciphertext: ArrayBuffer;
};
type StoredState = EncryptedState | OfflineState | undefined;
const empty = (): OfflineState => ({ session: null, server: null, etag: null, operations: [] });
const encrypted = (value: StoredState): value is EncryptedState =>
  !!value && 'format' in value && value.format === 2;
let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('max-tareas-private', 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
      if (!db.objectStoreNames.contains('keys')) db.createObjectStore('keys');
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
    request.onblocked = () => {
      blocked = true;
      database = undefined;
      reject(new Error('Cierra las otras pestañas de Max Tareas para actualizar los datos locales.'));
    };
    request.onerror = () => { database = undefined; reject(request.error); };
  });
}

function readValue<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).get(key);
    tx.oncomplete = () => resolve(request.result as T | undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('No se pudo leer el dispositivo.'));
  });
}

async function getKey(db: IDBDatabase, create: boolean): Promise<CryptoKey> {
  const existing = await readValue<CryptoKey>(db, 'keys', 'state-key');
  if (existing) return existing;
  if (!create) throw new Error('No se encuentra la clave de los datos locales.');
  const candidate = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite');
    const store = tx.objectStore('keys');
    const request = store.get('state-key');
    let key: CryptoKey = candidate;
    request.onsuccess = () => {
      if (request.result) key = request.result as CryptoKey;
      else store.put(candidate, 'state-key');
    };
    tx.oncomplete = () => resolve(key);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('No se pudo guardar la clave local.'));
  });
}

export async function encryptState(state: OfflineState, key: CryptoKey): Promise<EncryptedState> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
    new TextEncoder().encode(JSON.stringify(state)));
  return { format: 2, version: crypto.randomUUID(), iv: iv.buffer, ciphertext };
}

export async function decryptState(value: EncryptedState, key: CryptoKey): Promise<OfflineState> {
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: value.iv }, key, value.ciphertext);
  return JSON.parse(new TextDecoder().decode(plaintext)) as OfflineState;
}

async function decodeState(db: IDBDatabase, value: StoredState): Promise<OfflineState> {
  if (!encrypted(value)) return value ?? empty();
  return decryptState(value, await getKey(db, false));
}

// El cifrado es asíncrono. La versión se compara dentro de la transacción
// para conservar los cambios de otras pestañas durante el cifrado.
function compareAndStore(db: IDBDatabase, previous: StoredState, next: EncryptedState): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite');
    const store = tx.objectStore('state');
    const request = store.get('personal');
    let saved = false;
    request.onsuccess = () => {
      const current = request.result as StoredState;
      const same = encrypted(previous) && encrypted(current)
        ? previous.version === current.version
        : !encrypted(previous) && !encrypted(current) && JSON.stringify(previous) === JSON.stringify(current);
      if (same) { store.put(next, 'personal'); saved = true; }
    };
    tx.oncomplete = () => resolve(saved);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('No se pudo guardar en el dispositivo.'));
  });
}

export async function readPrivateState(): Promise<OfflineState> {
  const db = await openDatabase();
  const value = await readValue<Exclude<StoredState, undefined>>(db, 'state', 'personal');
  // Migra la copia anterior sin perder operaciones pendientes.
  if (value && !encrypted(value)) return changePrivateState(state => structuredClone(state));
  return decodeState(db, value);
}

// La función puede repetirse si otra pestaña guardó antes.
export async function changePrivateState<T>(fn: (state: OfflineState) => T): Promise<T> {
  const db = await openDatabase();
  for (let attempt = 0; attempt < 20; attempt++) {
    const previous = await readValue<Exclude<StoredState, undefined>>(db, 'state', 'personal');
    const state = await decodeState(db, previous);
    const result = fn(state);
    const next = await encryptState(state, await getKey(db, true));
    if (await compareAndStore(db, previous, next)) return result;
  }
  throw new Error('Otra pestaña está guardando cambios. Inténtalo de nuevo.');
}
