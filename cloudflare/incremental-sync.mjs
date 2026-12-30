import { runSync } from '../tools/notion-sync/core.mjs';

const OVERLAP_MS = 2 * 60 * 1000;
const FULL_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Se llama bajo el bloqueo del Worker. Un fallo obliga a reconciliar todo en la siguiente pasada.
export async function runScheduledSync({ db, notion, store, today, live, sourceId, started = Date.now(), sync = runSync }) {
  if (!live) return { ...await sync({ notion, store, today, live: false, log: () => {} }), mode: 'full' };
  const checkpoint = await db.prepare('SELECT * FROM sync_checkpoint WHERE id = 1').first();
  const signature = await notion.prepareSync();
  const full = !checkpoint || checkpoint.source_id !== sourceId || checkpoint.running ||
    checkpoint.context_signature !== signature ||
    started < checkpoint.last_success_ms || started - checkpoint.last_full_ms >= FULL_INTERVAL_MS;
  await db.prepare(`INSERT INTO sync_checkpoint (id, source_id, last_success_ms, last_full_ms, context_signature, running)
    VALUES (1, ?, 0, 0, ?, 1) ON CONFLICT(id) DO UPDATE SET running = 1`)
    .bind(sourceId, signature).run();
  const since = full ? null : new Date(Math.max(0, checkpoint.last_success_ms - OVERLAP_MS)).toISOString();
  const result = await sync({ notion, store, today, live: true, since, log: () => {} });
  if (!result.failures) {
    await db.prepare('UPDATE sync_checkpoint SET source_id = ?, last_success_ms = ?, last_full_ms = ?, context_signature = ?, running = 0 WHERE id = 1')
      .bind(sourceId, started, full || result.fullScan ? started : checkpoint.last_full_ms, signature).run();
  }
  return { ...result, mode: full || result.fullScan ? 'full' : 'incremental' };
}
