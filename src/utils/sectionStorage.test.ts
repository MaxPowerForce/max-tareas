import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSection, readSection, saveSection } from './sectionStorage';

afterEach(() => vi.unstubAllGlobals());

describe('Sección guardada', () => {
  it('recupera la sección de cada cuenta por separado', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    saveSection('uno', 'important');
    saveSection('dos', 'project:abc');
    expect(readSection('uno')).toBe('important');
    expect(readSection('dos')).toBe('project:abc');
    expect(readSection('tres')).toBe('myday');
    saveSection('uno', 'desconocida');
    expect(readSection('uno')).toBe('important');
  });

  it('tolera que el navegador bloquee el almacenamiento', () => {
    vi.stubGlobal('window', {
      get localStorage(): never { throw new Error('Bloqueado'); },
    });
    expect(readSection('uno')).toBe('myday');
    expect(() => saveSection('uno', 'important')).not.toThrow();
  });

  it('rechaza secciones desconocidas y proyectos vacíos', () => {
    expect(isSection('project:')).toBe(false);
    expect(isSection('otra')).toBe(false);
    expect(isSection('done')).toBe(true);
  });
});
