import { describe, expect, it } from 'vitest';
import { decryptState, encryptState } from './privateDatabase';
import type { OfflineState } from './offlineStore';

const state: OfflineState = {
  session: { uid: 'personal', email: 'test@example.com', verifiedAt: 123 },
  server: { tasks: [{ id: 't1', title: 'Nota privada' }], projects: [], options: [] },
  etag: null, operations: [],
};
const makeKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

describe('cifrado local', () => {
  it('cifra la sesión y las tareas con una clave no exportable y un IV nuevo', async () => {
    const key = await makeKey();
    const first = await encryptState(state, key);
    const second = await encryptState(state, key);
    expect(key.extractable).toBe(false);
    expect(new Uint8Array(first.iv)).not.toEqual(new Uint8Array(second.iv));
    expect(new Uint8Array(first.ciphertext)).not.toEqual(new Uint8Array(second.ciphertext));
    expect(await decryptState(first, key)).toEqual(state);
  });
  it('rechaza datos alterados o una clave distinta', async () => {
    const key = await makeKey();
    const value = await encryptState(state, key);
    const corrupted = new Uint8Array(value.ciphertext.slice(0));
    corrupted[0] ^= 1;
    await expect(decryptState({ ...value, ciphertext: corrupted.buffer }, key)).rejects.toThrow();
    await expect(decryptState(value, await makeKey())).rejects.toThrow();
  });
});
