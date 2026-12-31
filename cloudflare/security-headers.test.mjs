import test from 'node:test';
import assert from 'node:assert/strict';
import { secureResponse } from './security-headers.mjs';
import worker from './worker.mjs';

test('las respuestas conservan su estado y añaden protección del navegador', async () => {
  const response = secureResponse(new Response('contenido', { status: 201, headers: { 'Cache-Control': 'no-store' } }), 'https://example.com');
  assert.equal(response.status, 201);
  assert.equal(await response.text(), 'contenido');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.match(response.headers.get('Content-Security-Policy'), /script-src 'self';/);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.ok(response.headers.has('Strict-Transport-Security'));
  assert.equal(secureResponse(new Response(), 'http://localhost').headers.has('Strict-Transport-Security'), false);
});

test('el Worker protege también las respuestas denegadas', async () => {
  const response = await worker.fetch(new Request('https://example.com/api/session'), {});
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
});
