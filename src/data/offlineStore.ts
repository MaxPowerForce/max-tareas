import { changePrivateState as changeState } from './privateDatabase';
export { readPrivateState as readState, changePrivateState as changeState } from './privateDatabase';

export type Row = Record<string, unknown> & { id: string };
export type Snapshot = { tasks: Row[]; projects: Row[]; options: Row[] };
export type Kind = keyof Snapshot;
export type Operation = {
  key: string; method: 'PUT' | 'PATCH' | 'DELETE'; kind: Kind; id: string;
  data?: Record<string, unknown>; base: Row | null; overwrite?: boolean; blocked?: boolean;
};
export type OfflineState = {
  session: { uid: string; email: string; verifiedAt: number } | null;
  server: Snapshot | null; etag: string | null; operations: Operation[];
  revision?: number;
  lease?: { owner: string; until: number };
};
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('max-tareas-state') : null;
export function notifyState() {
  window.dispatchEvent(new Event('cloud-local-state'));
  channel?.postMessage('changed');
}
if (channel) channel.onmessage = () => window.dispatchEvent(new Event('cloud-local-state'));

export function applyOperation(snapshot: Snapshot, op: Operation): Snapshot {
  const next = { ...snapshot, [op.kind]: snapshot[op.kind].map(row => ({ ...row })) };
  const rows = next[op.kind];
  if (op.method === 'PUT') {
    const existing = rows.find(row => row.id === op.id);
    if (existing && op.overwrite) Object.assign(existing, op.data);
    else if (!existing) rows.push({ ...op.data, id: op.id });
  } else if (op.method === 'PATCH') {
    const row = rows.find(item => item.id === op.id);
    if (row) Object.assign(row, op.data);
    else if (op.overwrite && op.base) rows.push({ ...op.base, ...op.data, id: op.id });
  } else {
    next[op.kind] = rows.filter(row => row.id !== op.id);
    if (op.kind !== 'tasks') {
      const fields = op.kind === 'projects' ? ['projectId'] : ['categoryId', 'placeId'];
      next.tasks = next.tasks.map(task => {
        const copy = { ...task };
        for (const field of fields) if (copy[field] === op.id) copy[field] = '';
        return copy;
      });
    }
  }
  return next;
}
export function visibleSnapshot(state: OfflineState): Snapshot | null {
  return state.server ? state.operations.reduce(applyOperation, state.server) : null;
}
export const OFFLINE_LEASE_MS = 30 * 24 * 60 * 60 * 1000;
export function offlineSessionValid(state: OfflineState, now = Date.now()) {
  return !!state.session && now >= state.session.verifiedAt && now - state.session.verifiedAt < OFFLINE_LEASE_MS;
}
export async function forgetDevice() {
  await changeState(state => {
    state.session = null; state.server = null; state.etag = null; state.operations = []; delete state.lease;
  });
  notifyState();
}

