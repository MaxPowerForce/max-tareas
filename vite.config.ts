import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig(async ({ mode }) => {
  // La vista previa de esta rama nunca se conecta al Firebase de producción.
  const pagesPreview = process.env.CF_PAGES_BRANCH === 'experimento/cloudflare-d1';
  const cloud = mode.startsWith('cloudflare') || pagesPreview;
  const local = mode === 'cloudflare-local';
  const localPlugin = local ? (await import('./cloudflare/local.mjs')).localCloudflare() : null;
  return {
    plugins: [react(), ...(mode === 'cloudflare-worker' ? [cloudflare()] : []), ...(localPlugin ? [localPlugin] : [])],
    resolve: {
      alias: cloud ? [{ find: /^\.\.\/data\/repository$/, replacement: fileURLToPath(new URL('./src/data/cloudRepository.ts', import.meta.url)) }] : [],
    },
    define: { 'import.meta.env.VITE_CLOUD_PREVIEW': JSON.stringify(pagesPreview ? 'true' : 'false') },
    build: { outDir: cloud && !pagesPreview ? 'dist-cloudflare' : 'dist', sourcemap: false },
  };
});
