import { bindings, defineConfig, triggers } from 'cf/config';

// La producción exige los recursos existentes. Los secretos se conservan en Cloudflare.
if (process.env.DEPLOY_PRODUCTION === 'true') {
  for (const key of ['CLOUDFLARE_D1_ID', 'ACCESS_TEAM_DOMAIN', 'ACCESS_AUD']) {
    if (!process.env[key]) throw new Error(`Falta ${key} para desplegar en producción.`);
  }
  if (process.env.ENABLE_NOTION_CRON !== 'true') throw new Error('Falta habilitar el cron de Notion.');
}

export default defineConfig({
  worker: {
    name: 'max-tareas-cloudflare-test',
    entrypoint: './cloudflare/worker.mjs',
    compatibilityDate: '2026-12-27',
    assets: { runWorkerFirst: true, notFoundHandling: 'single-page-application' },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: process.env.CLOUDFLARE_D1_ID || '00000000-0000-0000-0000-000000000000',
        name: 'max-tareas-cloudflare-test',
      }),
      ACCESS_TEAM_DOMAIN: bindings.text(process.env.ACCESS_TEAM_DOMAIN || ''),
      ACCESS_AUD: bindings.text(process.env.ACCESS_AUD || ''),
    },
    triggers: process.env.ENABLE_NOTION_CRON === 'true'
      ? [triggers.scheduled({ schedule: '*/10 * * * *' })]
      : [],
  },
});
