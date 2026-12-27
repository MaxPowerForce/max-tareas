import { describe, expect, it } from 'vitest';
import { isInMyDay } from './taskMembership';

describe('Mi día', () => {
  it('conserva una marca de cualquier fecha', () => {
    expect(isInMyDay({ myDay: '2020-01-01' })).toBe(true);
    expect(isInMyDay({ myDay: '2026-12-27' })).toBe(true);
  });

  it('deja de mostrar la marca al quitarla', () => {
    expect(isInMyDay({ myDay: null })).toBe(false);
    expect(isInMyDay({ myDay: '' })).toBe(false);
  });
});
