import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '../lib/firebase';
import {
  optionFromMap,
  projectFromMap,
  taskFromMap,
  taskSortKey,
  taskToMap,
  type OptionItem,
  type OptionKind,
  type Project,
  type Task,
} from '../types/models';

/**
 * Único punto de acceso a Firestore.
 * Estructura: users/{uid}/tasks, users/{uid}/projects y users/{uid}/options
 */
export class Repository {
  private readonly uid: string;

  constructor(uid: string) {
    this.uid = uid;
  }

  private get tasksCol() {
    return collection(db, 'users', this.uid, 'tasks');
  }

  private get projectsCol() {
    return collection(db, 'users', this.uid, 'projects');
  }

  private get optionsCol() {
    return collection(db, 'users', this.uid, 'options');
  }

  // ------------------------------------------------------------- lecturas

  watchTasks(
    onData: (tasks: Task[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return onSnapshot(
      this.tasksCol,
      (snap) => {
        const list = snap.docs.map((d) => taskFromMap(d.id, d.data()));
        list.sort((a, b) => taskSortKey(a) - taskSortKey(b));
        onData(list);
      },
      (err) => onError?.(err),
    );
  }

  watchProjects(
    onData: (projects: Project[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const q = query(this.projectsCol, orderBy('createdAt'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => projectFromMap(d.id, d.data())));
      },
      (err) => onError?.(err),
    );
  }

  watchOptions(
    onData: (options: OptionItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const q = query(this.optionsCol, orderBy('createdAt'));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => optionFromMap(d.id, d.data())));
      },
      (err) => onError?.(err),
    );
  }

  // --------------------------------------------------------------- tareas
  // Escrituras fire-and-forget: Firestore las aplica en local al instante y
  // las sincroniza cuando hay conexión (patrón offline-first).

  addTask(t: Task): void {
    void addDoc(this.tasksCol, taskToMap(t)).catch(() => {});
  }

  /**
   * Guarda los campos editables de la tarea. No toca 'order' ni 'createdAt'
   * para no pisar un reordenamiento hecho desde otra pantalla o dispositivo.
   */
  updateTask(t: Task): Promise<void> {
    const data = taskToMap(t);
    delete data.order;
    delete data.createdAt;
    return updateDoc(doc(this.tasksCol, t.id), data);
  }

  patchTask(id: string, data: Record<string, unknown>): Promise<void> {
    return updateDoc(doc(this.tasksCol, id), data);
  }

  deleteTask(id: string): Promise<void> {
    return deleteDoc(doc(this.tasksCol, id));
  }

  // ------------------------------------------------------------ proyectos

  addProject(name: string): string {
    const ref = doc(this.projectsCol);
    void setDoc(ref, { name, createdAt: Timestamp.now() }).catch(() => {});
    return ref.id;
  }

  renameProject(id: string, name: string): Promise<void> {
    return updateDoc(doc(this.projectsCol, id), { name });
  }

  /** Borra el proyecto. Sus tareas NO se borran: se quedan sin proyecto. */
  async deleteProject(id: string): Promise<void> {
    const q = query(this.tasksCol, where('projectId', '==', id));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.update(d.ref, { projectId: '' });
    }
    batch.delete(doc(this.projectsCol, id));
    await batch.commit();
  }

  // ------------------------------------------------- categorías y lugares

  addOption(kind: OptionKind, name: string, color: number): string {
    const ref = doc(this.optionsCol);
    void setDoc(ref, {
      kind,
      name,
      color,
      createdAt: Timestamp.now(),
    }).catch(() => {});
    return ref.id;
  }

  updateOption(id: string, name: string, color: number): Promise<void> {
    return updateDoc(doc(this.optionsCol, id), { name, color });
  }

  /** Borra la opción y la quita de las tareas que la usaban. */
  async deleteOption(option: OptionItem): Promise<void> {
    const field = option.kind === 'category' ? 'categoryId' : 'placeId';
    const q = query(this.tasksCol, where(field, '==', option.id));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.update(d.ref, { [field]: '' });
    }
    batch.delete(doc(this.optionsCol, option.id));
    await batch.commit();
  }
}
