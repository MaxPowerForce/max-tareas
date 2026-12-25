import { describe, expect, it } from 'vitest';

import { argbToCss, dateOnly, dayKey, fmtDate, isOverdue, norm } from './utils';

describe('dayKey', () => {
  it('da formato yyyy-MM-dd con ceros a la izquierda', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 23))).toBe('2026-12-23');
  });
});

describe('dateOnly', () => {
  it('conserva solo año, mes y día en UTC', () => {
    const d = dateOnly(new Date(2026, 11, 23, 18, 45, 30));
    expect(d.toISOString()).toBe('2026-12-23T00:00:00.000Z');
  });
});

describe('fmtDate', () => {
  it('devuelve Hoy, Mañana, Ayer', () => {
    const now = new Date(2026, 11, 25);
    expect(fmtDate(new Date(2026, 11, 25), now)).toBe('Hoy');
    expect(fmtDate(new Date(2026, 11, 26), now)).toBe('Mañana');
    expect(fmtDate(new Date(2026, 11, 24), now)).toBe('Ayer');
  });

  it('formatea fechas lejanas como día de la semana, día y mes', () => {
    expect(fmtDate(new Date(2000, 0, 3))).toBe('lun, 3 ene');
    expect(fmtDate(new Date(2024, 1, 29))).toBe('jue, 29 feb');
  });
});

describe('isOverdue', () => {
  it('detecta fechas pasadas y futuras', () => {
    expect(isOverdue(new Date(2000, 0, 1))).toBe(true);
    expect(isOverdue(new Date(2999, 0, 1))).toBe(false);
  });
});

describe('argbToCss', () => {
  it('convierte enteros ARGB a hex CSS', () => {
    expect(argbToCss(0xffe0e0e0)).toBe('#e0e0e0');
    expect(argbToCss(0xffffcdd2)).toBe('#ffcdd2');
  });
});

describe('norm', () => {
  it('pasa a minúsculas y quita tildes y eñes', () => {
    expect(norm('Canción ÁRBOL Ñoño')).toBe('cancion arbol nono');
  });

  it('deja igual el texto vacío', () => {
    expect(norm('')).toBe('');
  });
});
