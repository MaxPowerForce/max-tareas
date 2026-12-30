import { createNotionClient } from '../tools/notion-sync/notion.mjs';
import { runSync } from '../tools/notion-sync/core.mjs';
import { PROPS } from '../tools/notion-sync/config.mjs';
import { createD1Store } from './sync-store.mjs';

// Solo devuelve recuentos. Esta prueba nunca aplica cambios en Notion ni en D1.
export async function checkNotion(env, createClient = createNotionClient) {
  if (!env.NOTION_TOKEN || !env.NOTION_DATABASE_ID) return null;
  const start = performance.now();
  const notion = createClient({
    token: env.NOTION_TOKEN, databaseId: env.NOTION_DATABASE_ID,
    dataSourceId: env.NOTION_DATA_SOURCE_ID || undefined, props: PROPS, log: () => {},
  });
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: env.TZ_NAME || 'Europe/Madrid',
  }).format(new Date());
  const { ops } = await runSync({
    notion, store: createD1Store(env.DB), today, live: false, log: () => {},
    maxDeletes: Infinity, maxCreates: Infinity,
  });
  return {
    milliseconds: Math.round(performance.now() - start),
    unchanged: ops.unchanged, merges: ops.merges.length,
    createInApp: ops.createInApp.length, createInNotion: ops.createInNotion.length,
    deleteInApp: ops.deleteInApp.length, archiveInNotion: ops.archiveInNotion.length,
    conflicts: ops.conflicts,
  };
}
