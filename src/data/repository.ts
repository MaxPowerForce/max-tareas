import { optionFromMap, projectFromMap, taskFromMap, taskSortKey, type OptionItem, type OptionKind, type Project, type Task } from '../types/models';

type Row = Record<string, unknown> & { id: string };
type Snapshot = { tasks: Row[]; projects: Row[]; options: Row[] };
type Listener = (snapshot: Snapshot) => void;
const dates = (row: Row) => ({
  ...row,
  createdAt: typeof row.createdAt === 'string' ? new Date(row.createdAt) : row.createdAt,
  dueDate: typeof row.dueDate === 'string' ? new Date(row.dueDate) : row.dueDate,
});
const serialize = (task: Task) => ({
  ...task, id: undefined, createdAt: task.createdAt.toISOString(), dueDate: task.dueDate?.toISOString() ?? null,
});

// Adaptador para la API privada. Las escrituras se ordenan para conservar cambios consecutivos.
export class Repository {
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  private loading = false;
  private refreshRequested = false;
  private generation = 0;
  private etag: string | null = null;
  private snapshot: Snapshot | null = null;
  private errors = new Set<(error: Error) => void>();

  constructor(_uid: string) {}

  private async refresh() {
    if (this.pending || document.visibilityState === 'hidden' || !this.listeners.size) return;
    if (this.loading) { this.refreshRequested = true; return; }
    this.loading = true;
    const generation = this.generation;
    try {
      const res = await fetch('/api/snapshot', {
        cache: 'no-store', headers: this.snapshot && this.etag ? { 'If-None-Match': this.etag } : {},
      });
      if (res.status === 304) return;
      if (!res.ok) throw new Error('No se pudieron cargar las tareas.');
      const data: Snapshot = await res.json();
      if (!this.pending && generation === this.generation) {
        this.snapshot = data;
        this.etag = res.headers.get('ETag');
        this.listeners.forEach((fn) => fn(data));
      }
    } catch (error) {
      this.errors.forEach((fn) => fn(error instanceof Error ? error : new Error('Sin conexión.')));
    } finally {
      this.loading = false;
      if (this.refreshRequested) {
        this.refreshRequested = false;
        void this.refresh();
      }
    }
  }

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
    if (this.snapshot) fn(this.snapshot);
    if (first) {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('focus', this.onFocus);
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
      }
    };
  }

  private write(method: string, kind: string, id: string, data?: Record<string, unknown>) {
    this.generation++;
    this.pending++;
    const operation = this.queue.then(async () => {
      const res = await fetch(`/api/records/${kind}/${id}`, {
        method, headers: { 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
      });
      if (!res.ok) throw new Error('No se pudo guardar el cambio. Comprueba la conexión.');
    });
    this.queue = operation.catch(() => {});
    return operation.catch((error: unknown) => {
      window.dispatchEvent(new CustomEvent('cloud-save-error', { detail: error instanceof Error ? error.message : 'Error al guardar.' }));
      throw error;
    }).finally(() => {
      this.pending--;
      if (!this.pending) void this.refresh();
    });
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
