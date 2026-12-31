import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig(async ({ mode }) => {
  const localPlugin = mode === 'cloudflare-local'
    ? (await import('./cloudflare/local.mjs')).localCloudflare() : null;
  return {
    plugins: [react(), ...(mode === 'cloudflare-worker' ? [cloudflare()] : []), ...(localPlugin ? [localPlugin] : [])],
    build: { outDir: 'dist', sourcemap: false },
  };
});
