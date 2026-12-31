import { optionFromMap, projectFromMap, taskFromMap, taskSortKey, type OptionItem, type OptionKind, type Project, type Task } from '../types/models';
import { applyOperation, changeState, notifyState, offlineSessionValid, readState, visibleSnapshot, type Kind, type Operation, type Snapshot } from './offlineStore';

type Row = Snapshot['tasks'][number];
type Listener = (snapshot: Snapshot) => void;
const dates = (row: Row) => ({
  ...row,
  createdAt: typeof row.createdAt === 'string' ? new Date(row.createdAt) : row.createdAt,
  dueDate: typeof row.dueDate === 'string' ? new Date(row.dueDate) : row.dueDate,
});
const serialize = (task: Task) => ({
  ...task, id: undefined, createdAt: task.createdAt.toISOString(), dueDate: task.dueDate?.toISOString() ?? null,
});
function deepEqual(a: unknown, b: unknown): boolean {
  const left = a ?? null;
  const right = b ?? null;
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => deepEqual(item, right[i]));
  }
  const objA = left as Record<string, unknown>;
  const objB = right as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.hasOwn(objB, key) && deepEqual(objA[key], objB[key]));
}

// Las escrituras se guardan primero en el dispositivo y se envían en orden.
export class Repository {
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private loading = false;
  private syncing = false;
  private owner = crypto.randomUUID();
  private errors = new Set<(error: Error) => void>();

  constructor(_uid: string) {}

  private async publish() {
    const state = await readState();
    const snapshot = visibleSnapshot(state);
    if (snapshot) this.listeners.forEach(fn => fn(snapshot));
    window.dispatchEvent(new CustomEvent('cloud-sync-status', {
      detail: {
        pending: state.operations.length,
        blocked: !!state.operations[0]?.blocked,
        hasSession: !!state.session,
      },
    }));
  }

  private async refresh() {
    if (document.visibilityState === 'hidden' || !this.listeners.size || this.loading) return;
    this.loading = true;
    try {
      await this.publish();
      await this.flush();
      const state = await readState();
      if (state.operations.length || !navigator.onLine) return;
      const res = await fetch('/api/snapshot', {
        cache: 'no-store', redirect: 'manual',
        headers: state.server && state.etag ? { 'If-None-Match': state.etag } : {},
      });
      if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) {
        window.dispatchEvent(new Event('cloud-auth-required')); return;
      }
      if (res.status !== 304 && (!res.ok || !res.headers.get('content-type')?.includes('application/json'))) return;
      const data: Snapshot | null = res.status === 304 ? null : await res.json();
      await changeState(s => {
        if (s.operations.length || !s.session || (s.revision ?? 0) !== (state.revision ?? 0)) return;
        s.session.verifiedAt = Date.now();
        if (data) { s.server = data; s.etag = res.headers.get('ETag'); }
      });
      notifyState();
      await this.publish();
    } catch (error) {
      const state = await readState().catch(() => null);
      if (!state?.server) this.errors.forEach(fn => fn(error instanceof Error ? error : new Error('Sin conexión.')));
    } finally { this.loading = false; }
  }

  private async flush() {
    if (this.syncing || !navigator.onLine) return;
    this.syncing = true;
    try {
      const acquired = await changeState(s => {
        if (s.lease && s.lease.until > Date.now() && s.lease.owner !== this.owner) return false;
        s.lease = { owner: this.owner, until: Date.now() + 45000 }; return true;
      });
      if (!acquired) return;
      for (;;) {
        const op = await changeState(s => {
          if (s.lease?.owner !== this.owner) return null;
          s.lease.until = Date.now() + 45000;
          return s.operations[0] ?? null;
        });
        if (!op || op.blocked || !navigator.onLine) break;
        let res: Response;
        try {
          res = await fetch('/api/offline-operation', {
            method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(op), signal: AbortSignal.timeout(20000),
          });
        } catch { break; }
        if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) {
          window.dispatchEvent(new Event('cloud-auth-required')); break;
        }
        if (res.status === 409 || (res.status >= 400 && res.status < 500)) {
          await changeState(s => { if (s.operations[0]?.key === op.key) s.operations[0].blocked = true; });
          notifyState(); break;
        }
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) break;
        await changeState(s => {
          if (s.operations[0]?.key !== op.key || !s.server) return;
          s.server = applyOperation(s.server, op);
          s.operations.shift(); s.etag = null; s.revision = (s.revision ?? 0) + 1;
        });
        notifyState();
      }
    } finally {
      await changeState(s => { if (s.lease?.owner === this.owner) delete s.lease; });
      this.syncing = false;
      await this.publish();
    }
  }

  private onLocal = () => { void this.publish(); };
  private onOnline = () => { void this.refresh(); };
  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    } else {
      this.startTimer();
      void this.refresh();
    }
  };

  private onFocus = () => { if (document.visibilityState !== 'hidden') void this.refresh(); };

  private startTimer() {
    if (!this.timer && document.visibilityState !== 'hidden') {
      this.timer = setInterval(() => void this.refresh(), 60000);
    }
  }

  private watch(fn: Listener, onError?: (error: Error) => void) {
    const first = !this.listeners.size;
    this.listeners.add(fn);
    if (onError) this.errors.add(onError);
    if (!first) void this.publish();
    if (first) {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('focus', this.onFocus);
      window.addEventListener('online', this.onOnline);
      window.addEventListener('cloud-retry-sync', this.onOnline);
      window.addEventListener('cloud-local-state', this.onLocal);
      this.startTimer();
      void this.refresh();
    }
    return () => {
      this.listeners.delete(fn);
      if (onError) this.errors.delete(onError);
      if (!this.listeners.size) {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        document.removeEventListener('visibilitychange', this.onVisibility);
        window.removeEventListener('focus', this.onFocus);
        window.removeEventListener('online', this.onOnline);
        window.removeEventListener('cloud-retry-sync', this.onOnline);
        window.removeEventListener('cloud-local-state', this.onLocal);
      }
    };
  }

  private async write(method: Operation['method'], kind: Kind, id: string, data?: Record<string, unknown>) {
    try {
      await changeState(s => {
        const view = visibleSnapshot(s);
        if (!view || !offlineSessionValid(s)) {
          throw new Error('No hay una sesión local válida.');
        }
        const base = view[kind].find(row => row.id === id) ?? null;
        const changes = method === 'PATCH' && data && base
          ? Object.fromEntries(Object.entries(data).filter(([key, value]) =>
            !deepEqual(value, base[key])))
          : data;
        if (method === 'PATCH' && changes && !Object.keys(changes).length) return;
        s.operations.push({ key: crypto.randomUUID(), method, kind, id, data: changes, base });
        s.revision = (s.revision ?? 0) + 1;
      });
      notifyState();
      void this.publish();
      void this.flush().then(() => this.refresh());
    } catch (error) {
      window.dispatchEvent(new CustomEvent('cloud-save-error', { detail: 'No se pudo guardar en el dispositivo.' }));
      throw error;
    }
  }

  watchTasks(onData: (tasks: Task[]) => void, onError?: (error: Error) => void) {
    return this.watch((s) => onData(s.tasks.map((r) => taskFromMap(r.id, dates(r))).sort((a, b) => taskSortKey(a) - taskSortKey(b))), onError);
  }
  watchProjects(onData: (projects: Project[]) => void, onError?: (error: Error) => void) {
    return this.watch((s) => onData(s.projects.map((r) => projectFromMap(r.id, dates(r))).sort((a, b) => +a.createdAt - +b.createdAt)), onError);
  }
  watchOptions(onData: (options: OptionItem[]) => void, onError?: (error: Error) => void) {
    return this.watch((s) => onData(s.options.map((r) => optionFromMap(r.id, dates(r))).sort((a, b) => +a.createdAt - +b.createdAt)), onError);
  }
  addTask(task: Task) { void this.write('PUT', 'tasks', task.id || crypto.randomUUID(), serialize(task)).catch(() => {}); }
  updateTask(task: Task) {
    const { id: _id, createdAt: _createdAt, order: _order, ...data } = serialize(task);
    return this.write('PATCH', 'tasks', task.id, data);
  }
  patchTask(id: string, data: Record<string, unknown>) { return this.write('PATCH', 'tasks', id, data); }
  deleteTask(id: string) { return this.write('DELETE', 'tasks', id); }
  addProject(name: string) {
    const id = crypto.randomUUID();
    void this.write('PUT', 'projects', id, { name, createdAt: new Date().toISOString() }).catch(() => {});
    return id;
  }
  renameProject(id: string, name: string) { return this.write('PATCH', 'projects', id, { name }); }
  deleteProject(id: string) { return this.write('DELETE', 'projects', id); }
  addOption(kind: OptionKind, name: string, color: number) {
    const id = crypto.randomUUID();
    void this.write('PUT', 'options', id, { kind, name, color, createdAt: new Date().toISOString() }).catch(() => {});
    return id;
  }
  updateOption(id: string, name: string, color: number) { return this.write('PATCH', 'options', id, { name, color }); }
  deleteOption(option: OptionItem) { return this.write('DELETE', 'options', option.id); }
}
