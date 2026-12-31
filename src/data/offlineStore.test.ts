import { describe, expect, it } from 'vitest';
import { applyOperation, offlineSessionValid, OFFLINE_LEASE_MS, visibleSnapshot, type OfflineState, type Snapshot } from './offlineStore';

const server: Snapshot = {
  tasks: [{ id: 't1', title: 'Uno', projectId: 'p1' }],
  projects: [{ id: 'p1', name: 'Proyecto' }], options: [],
};
describe('datos sin conexión', () => {
  it('aplica cambios en orden sin modificar la copia del servidor', () => {
    const state: OfflineState = { server, etag: null, session: null, operations: [
      { key: '1', method: 'PUT', kind: 'tasks', id: 't2', data: { title: 'Dos' }, base: null },
      { key: '2', method: 'PATCH', kind: 'tasks', id: 't2', data: { done: true }, base: { id: 't2', title: 'Dos' } },
      { key: '3', method: 'DELETE', kind: 'projects', id: 'p1', base: server.projects[0] },
    ] };
    const view = visibleSnapshot(state)!;
    expect(view.tasks[1]).toMatchObject({ id: 't2', title: 'Dos', done: true });
    expect(view.tasks[0].projectId).toBe('');
    expect(server.tasks[0].projectId).toBe('p1');
    expect(applyOperation(server, state.operations[0]).tasks).toHaveLength(2);
  });
  it('limita el acceso local al periodo de sesión', () => {
    const state: OfflineState = { server, etag: null, operations: [],
      session: { uid: 'personal', email: 'test@example.com', verifiedAt: 1000 } };
    expect(offlineSessionValid(state, 1001)).toBe(true);
    expect(offlineSessionValid(state, 1000 + OFFLINE_LEASE_MS)).toBe(false);
    expect(offlineSessionValid(state, 999)).toBe(false);
  });
});
