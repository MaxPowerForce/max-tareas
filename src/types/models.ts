import { Timestamp } from 'firebase/firestore';

/** Subtarea ("paso") dentro de una tarea. */
export interface SubTask {
  title: string;
  done: boolean;
}

export type OptionKind = 'category' | 'place';

export interface Task {
  id: string;
  title: string;
  /** '' = sin proyecto */
  projectId: string;
  /** '' = sin categoría */
  categoryId: string;
  /** '' = sin lugar */
  placeId: string;
  done: boolean;
  important: boolean;
  dueDate: Date | null;
  /** Fecha en que se añadió a "Mi día"; null indica que no está marcada. */
  myDay: string | null;
  notes: string;
  steps: SubTask[];
  createdAt: Date;
  /** Posición manual en las listas (menor = más arriba). null = createdAt desc. */
  order: number | null;
}

/** Un proyecto agrupa tareas (como una lista). */
export interface Project {
  id: string;
  name: string;
  createdAt: Date;
}

/** Una opción seleccionable: categoría o lugar, con su color de fondo. */
export interface OptionItem {
  id: string;
  kind: OptionKind;
  name: string;
  /** Color de fondo en formato ARGB (p. ej. 0xFFE0E0E0) */
  color: number;
  createdAt: Date;
}

function toDate(value: unknown, fallback: Date): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  return fallback;
}

function toNullableDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  return null;
}

export function subTaskFromMap(data: Record<string, unknown> = {}): SubTask {
  return {
    title: typeof data.title === 'string' ? data.title : '',
    done: typeof data.done === 'boolean' ? data.done : false,
  };
}

export function taskFromMap(id: string, data: Record<string, unknown> = {}): Task {
  const rawSteps = Array.isArray(data.steps) ? data.steps : [];
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    projectId: typeof data.projectId === 'string' ? data.projectId : '',
    categoryId: typeof data.categoryId === 'string' ? data.categoryId : '',
    placeId: typeof data.placeId === 'string' ? data.placeId : '',
    done: typeof data.done === 'boolean' ? data.done : false,
    important: typeof data.important === 'boolean' ? data.important : false,
    dueDate: toNullableDate(data.dueDate),
    myDay: typeof data.myDay === 'string' ? data.myDay : null,
    notes: typeof data.notes === 'string' ? data.notes : '',
    steps: rawSteps.map((s) =>
      subTaskFromMap(
        s && typeof s === 'object' ? (s as Record<string, unknown>) : {},
      ),
    ),
    createdAt: toDate(data.createdAt, new Date()),
    order: typeof data.order === 'number' ? data.order : null,
  };
}

export function taskToMap(t: Task): Record<string, unknown> {
  const map: Record<string, unknown> = {
    title: t.title,
    projectId: t.projectId,
    categoryId: t.categoryId,
    placeId: t.placeId,
    done: t.done,
    important: t.important,
    dueDate: t.dueDate ? Timestamp.fromDate(t.dueDate) : null,
    myDay: t.myDay,
    notes: t.notes,
    steps: t.steps.map((s) => ({ title: s.title, done: s.done })),
    createdAt: Timestamp.fromDate(t.createdAt),
  };
  if (t.order !== null) {
    map.order = t.order;
  }
  return map;
}

/** Clave para ordenar: posición manual o, si no hay, fecha de creación descendente. */
export function taskSortKey(t: Task): number {
  return t.order ?? -t.createdAt.getTime();
}

export function projectFromMap(
  id: string,
  data: Record<string, unknown> = {},
): Project {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    createdAt: toDate(data.createdAt, new Date()),
  };
}

export function optionFromMap(
  id: string,
  data: Record<string, unknown> = {},
): OptionItem {
  return {
    id,
    kind: data.kind === 'place' ? 'place' : 'category',
    name: typeof data.name === 'string' ? data.name : '',
    color: typeof data.color === 'number' ? data.color : 0xffe0e0e0,
    createdAt: toDate(data.createdAt, new Date()),
  };
}

/** Busca una opción por id (devuelve null si el id está vacío o no existe). */
export function findOption(
  list: OptionItem[],
  id: string,
): OptionItem | null {
  if (!id) return null;
  return list.find((o) => o.id === id) ?? null;
}
