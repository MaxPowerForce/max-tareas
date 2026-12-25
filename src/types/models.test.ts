import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';

import {
  findOption,
  optionFromMap,
  projectFromMap,
  subTaskFromMap,
  taskFromMap,
  taskSortKey,
  taskToMap,
  type OptionItem,
  type Task,
} from './models';

describe('SubTask', () => {
  it('tolera campos ausentes', () => {
    expect(subTaskFromMap({})).toEqual({ title: '', done: false });
  });

  it('lee título y estado', () => {
    expect(subTaskFromMap({ title: 'Pagar', done: true })).toEqual({
      title: 'Pagar',
      done: true,
    });
  });
});

describe('Task', () => {
  const created = new Date(2026, 11, 1, 10, 30);

  it('tolera un documento sin campos', () => {
    const t = taskFromMap('t1', {});
    expect(t.id).toBe('t1');
    expect(t.title).toBe('');
    expect(t.projectId).toBe('');
    expect(t.categoryId).toBe('');
    expect(t.placeId).toBe('');
    expect(t.done).toBe(false);
    expect(t.important).toBe(false);
    expect(t.dueDate).toBeNull();
    expect(t.myDay).toBeNull();
    expect(t.notes).toBe('');
    expect(t.steps).toEqual([]);
    expect(t.createdAt).toBeInstanceOf(Date);
    expect(t.order).toBeNull();
  });

  it('lee todos los campos, pasos y fechas', () => {
    const due = new Date(2026, 11, 24);
    const t = taskFromMap('t2', {
      title: 'Comprar pan',
      projectId: 'p1',
      categoryId: 'c1',
      placeId: 'l1',
      done: true,
      important: true,
      dueDate: Timestamp.fromDate(due),
      myDay: '2026-12-23',
      notes: 'nota',
      steps: [
        { title: 'Ir a la panadería', done: false },
        { title: 'Pagar', done: true },
      ],
      createdAt: Timestamp.fromDate(created),
      order: 3,
    });
    expect(t.title).toBe('Comprar pan');
    expect(t.projectId).toBe('p1');
    expect(t.categoryId).toBe('c1');
    expect(t.placeId).toBe('l1');
    expect(t.done).toBe(true);
    expect(t.important).toBe(true);
    expect(t.dueDate?.getTime()).toBe(due.getTime());
    expect(t.myDay).toBe('2026-12-23');
    expect(t.notes).toBe('nota');
    expect(t.steps.map((s) => s.title)).toEqual([
      'Ir a la panadería',
      'Pagar',
    ]);
    expect(t.steps[1].done).toBe(true);
    expect(t.createdAt.getTime()).toBe(created.getTime());
    expect(t.order).toBe(3);
  });

  it('sortKey usa order si existe y createdAt invertido si no', () => {
    const withOrder: Task = {
      id: 'a',
      title: 'A',
      projectId: '',
      categoryId: '',
      placeId: '',
      done: false,
      important: false,
      dueDate: null,
      myDay: null,
      notes: '',
      steps: [],
      createdAt: created,
      order: 2.5,
    };
    expect(taskSortKey(withOrder)).toBe(2.5);

    const noOrder: Task = { ...withOrder, id: 'b', order: null };
    expect(taskSortKey(noOrder)).toBe(-created.getTime());
  });

  it('taskToMap convierte fechas a Timestamp y omite order nulo', () => {
    const t: Task = {
      id: 'x',
      title: 'T',
      projectId: '',
      categoryId: '',
      placeId: '',
      done: false,
      important: false,
      dueDate: created,
      myDay: null,
      notes: 'n',
      steps: [{ title: 'Paso', done: false }],
      createdAt: created,
      order: null,
    };
    const map = taskToMap(t);
    expect(map.title).toBe('T');
    expect(map.createdAt).toEqual(Timestamp.fromDate(created));
    expect(map.dueDate).toEqual(Timestamp.fromDate(created));
    expect(map.steps).toEqual([{ title: 'Paso', done: false }]);
    expect('order' in map).toBe(false);

    const withOrder: Task = { ...t, id: 'y', order: 1.5 };
    expect(taskToMap(withOrder).order).toBe(1.5);
  });
});

describe('Project', () => {
  const created = new Date(2026, 11, 1, 10, 30);

  it('tolera campos ausentes', () => {
    const p = projectFromMap('p1', {});
    expect(p.id).toBe('p1');
    expect(p.name).toBe('');
    expect(p.createdAt).toBeInstanceOf(Date);
  });

  it('lee nombre y fecha de creación', () => {
    const p = projectFromMap('p1', {
      name: 'Casa',
      createdAt: Timestamp.fromDate(created),
    });
    expect(p.id).toBe('p1');
    expect(p.name).toBe('Casa');
    expect(p.createdAt.getTime()).toBe(created.getTime());
  });
});

describe('OptionItem', () => {
  it('tolera campos ausentes y usa color por defecto', () => {
    const o = optionFromMap('o1', {});
    expect(o.id).toBe('o1');
    expect(o.kind).toBe('category');
    expect(o.name).toBe('');
    expect(o.color).toBe(0xffe0e0e0);
    expect(o.createdAt).toBeInstanceOf(Date);
  });
});

describe('findOption', () => {
  const options: OptionItem[] = [
    {
      id: 'c1',
      kind: 'category',
      name: 'Casa',
      color: 0xffe0e0e0,
      createdAt: new Date(2026, 0, 1),
    },
  ];

  it('devuelve null si el id está vacío', () => {
    expect(findOption(options, '')).toBeNull();
  });

  it('devuelve null si no existe', () => {
    expect(findOption(options, 'x')).toBeNull();
  });

  it('devuelve la opción si existe', () => {
    expect(findOption(options, 'c1')?.name).toBe('Casa');
  });
});
