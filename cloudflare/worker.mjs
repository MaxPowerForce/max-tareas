import { authenticate, authenticateWidget } from './auth.mjs';
import { handleApi, handleOfflineOperation, handleWidgetApi } from './api.mjs';
import { createD1Store } from './sync-store.mjs';
import { createNotionClient } from '../tools/notion-sync/notion.mjs';
import { runScheduledSync } from './incremental-sync.mjs';
import { PROPS } from '../tools/notion-sync/config.mjs';
import { checkNotion } from './notion-check.mjs';
import { secureResponse } from './security-headers.mjs';

async function serve(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/widget/')) {
      const identity = await authenticateWidget(request, env);
      if (!identity) return Response.json({ error: 'Acceso denegado.' }, { status: 403 });
      try { return await handleWidgetApi(request, env.DB, identity); }
      catch { return Response.json({ error: 'No se pudo completar la operación.' }, { status: 500 }); }
    }
    const email = await authenticate(request, env);
    if (!email) return Response.json({ error: 'Acceso denegado.' }, { status: 403 });
    if (url.pathname === '/api/notion-check') {
      const headers = { 'Cache-Control': 'no-store' };
      if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) {
        return Response.json({ error: 'Solicitud no permitida.' }, { status: 403, headers });
      }
      try {
        const result = await checkNotion(env);
        return result
          ? Response.json(result, { headers })
          : Response.json({ error: 'Falta configurar Notion en Cloudflare.' }, { status: 503, headers });
      } catch {
        return Response.json({ error: 'No se pudo completar la prueba de Notion.' }, { status: 500, headers });
      }
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        if (url.pathname === '/api/offline-operation') return await handleOfflineOperation(request, env.DB, email);
        return await handleApi(request, env.DB, email);
      }
      catch { return Response.json({ error: 'No se pudo completar la operación.' }, { status: 500 }); }
    }
    return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    return secureResponse(await serve(request, env), request.url);
  },
  async scheduled(_event, env) {
    if (!env.NOTION_TOKEN || !env.NOTION_DATABASE_ID) return;
    const owner = crypto.randomUUID();
    const now = Date.now();
    const lock = await env.DB.prepare(
      'INSERT INTO sync_lock (id, owner, expires) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, expires = excluded.expires WHERE sync_lock.expires < ?',
    ).bind(owner, now + 16 * 60 * 1000, now).run();
    if (!lock.meta.changes) return;
    try {
      await env.DB.prepare(
        "INSERT INTO sync_runs (id, started_at, finished_at, status, summary) VALUES (1, ?, NULL, 'running', NULL) ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, finished_at = NULL, status = 'running', summary = NULL",
      ).bind(new Date(now).toISOString()).run();
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: env.TZ_NAME || 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(new Date());
      const part = (type) => parts.find((p) => p.type === type).value;
      const today = `${part('year')}-${part('month')}-${part('day')}`;
      const notion = createNotionClient({
        token: env.NOTION_TOKEN, databaseId: env.NOTION_DATABASE_ID,
        dataSourceId: env.NOTION_DATA_SOURCE_ID || undefined, props: PROPS,
      });
      const result = await runScheduledSync({
        db: env.DB, notion, store: createD1Store(env.DB), today, live: env.NOTION_LIVE === 'true',
        sourceId: `${env.NOTION_DATABASE_ID}:${env.NOTION_DATA_SOURCE_ID || ''}`, started: now,
      });
      const summary = {
        mode: result.mode,
        unchanged: result.ops.unchanged, merges: result.ops.merges.length,
        createInApp: result.ops.createInApp.length, createInNotion: result.ops.createInNotion.length,
        deleteInApp: result.ops.deleteInApp.length, archiveInNotion: result.ops.archiveInNotion.length,
        conflicts: result.ops.conflicts, failures: result.failures || 0,
      };
      await env.DB.prepare('UPDATE sync_runs SET finished_at = ?, status = ?, summary = ? WHERE id = 1')
        .bind(new Date().toISOString(), result.failures ? 'failed' : 'ok', JSON.stringify(summary)).run();
      if (result.failures) throw new Error('La sincronización terminó con errores.');
    } catch (error) {
      await env.DB.prepare("UPDATE sync_runs SET finished_at = ?, status = 'failed' WHERE id = 1 AND status = 'running'")
        .bind(new Date().toISOString()).run();
      throw error;
    } finally {
      await env.DB.prepare('DELETE FROM sync_lock WHERE id = 1 AND owner = ?').bind(owner).run();
    }
  },
};
