import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDb } from './local.mjs';
import { handleWidgetApi } from './api.mjs';
import { authenticateWidget } from './auth.mjs';

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('API de widgets: lista Mi día ordenada y crea tareas rápidas en Tareas', async () => {
  const db = createLocalDb(':memory:');
  try {
    await db.prepare('DELETE FROM records').run();
    await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind(
      'tasks', 't1', JSON.stringify({ title: 'Segunda', done: false, myDay: '2026-12-31', order: 20, createdAt: '2026-12-31T08:00:00Z' }),
    ).run();
    await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind(
      'tasks', 't2', JSON.stringify({ title: 'Primera', done: false, myDay: '2026-12-31', order: 10, createdAt: '2026-12-31T07:00:00Z' }),
    ).run();
    await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind(
      'tasks', 't3', JSON.stringify({ title: 'Hecha', done: true, myDay: '2026-12-31', order: 1, createdAt: '2026-12-31T06:00:00Z' }),
    ).run();
    await db.prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?)').bind(
      'tasks', 't4', JSON.stringify({ title: 'Sin Mi día', done: false, myDay: null, order: 0, createdAt: '2026-12-31T05:00:00Z' }),
    ).run();

    // Rechaza si no hay identidad
    const unauth = await handleWidgetApi(new Request('http://localhost/api/widget/myday'), db, null);
    assert.equal(unauth.status, 403);

    // Devuelve solo tareas pendientes de Mi día ordenadas
    const listRes = await handleWidgetApi(new Request('http://localhost/api/widget/myday'), db, 'service:widget-client');
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.deepEqual(listBody.tasks, [
      { id: 't2', title: 'Primera' },
      { id: 't1', title: 'Segunda' },
    ]);

    // Rechaza título vacío
    const emptyRes = await handleWidgetApi(new Request('http://localhost/api/widget/quick-add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    }), db, 'service:widget-client');
    assert.equal(emptyRes.status, 400);

    // Crea tarea en Tareas (myDay: null, sin categoría/lugar/proyecto)
    const createRes = await handleWidgetApi(new Request('http://localhost/api/widget/quick-add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '  Comprar leche  ' }),
    }), db, 'service:widget-client');
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    assert.equal(created.title, 'Comprar leche');

    const storedRow = await db.prepare('SELECT data FROM records WHERE kind = ? AND id = ?').bind('tasks', created.id).first();
    const stored = JSON.parse(storedRow.data);
    assert.equal(stored.title, 'Comprar leche');
    assert.equal(stored.myDay, null);
    assert.equal(stored.projectId, '');
    assert.equal(stored.categoryId, '');
    assert.equal(stored.placeId, '');
    assert.equal(stored.done, false);
  } finally {
    db.close();
  }
});

test('authenticateWidget acepta Service Token RS256 válido y rechaza otro common_name', async () => {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = { ...(await crypto.subtle.exportKey('jwk', keyPair.publicKey)), kid: 'widget-test-kid' };
  const fetchImpl = async () => Response.json({ keys: [publicJwk] });
  const env = {
    ACCESS_TEAM_DOMAIN: 'test-team.cloudflareaccess.com',
    ACCESS_AUD: 'aud-123',
    ACCESS_EMAIL: 'user@example.com',
    WIDGET_SERVICE_TOKEN_CLIENT_ID: 'client-id-ok.access',
  };
  const sign = async (claims) => {
    const headerPart = b64url({ alg: 'RS256', kid: 'widget-test-kid' });
    const claimsPart = b64url({
      iss: 'https://test-team.cloudflareaccess.com',
      aud: ['aud-123'],
      exp: Math.floor(Date.now() / 1000) + 300,
      ...claims,
    });
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      keyPair.privateKey,
      new TextEncoder().encode(`${headerPart}.${claimsPart}`),
    );
    return `${headerPart}.${claimsPart}.${Buffer.from(sig).toString('base64url')}`;
  };

  const validJwt = await sign({ common_name: 'client-id-ok.access' });
  const wrongJwt = await sign({ common_name: 'otro-client.access' });

  const okIdentity = await authenticateWidget(
    new Request('https://tareas.example/api/widget/myday', { headers: { 'Cf-Access-Jwt-Assertion': validJwt } }),
    env,
    fetchImpl,
  );
  assert.equal(okIdentity, 'service:client-id-ok.access');

  const badIdentity = await authenticateWidget(
    new Request('https://tareas.example/api/widget/myday', { headers: { 'Cf-Access-Jwt-Assertion': wrongJwt } }),
    env,
    fetchImpl,
  );
  assert.equal(badIdentity, null);
});
