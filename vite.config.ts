import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  base: './',
  build: { outDir: 'dist/web', emptyOutDir: true, assetsInlineLimit: 8192 },
  server: { proxy: { '/api': 'http://127.0.0.1:4173', '/health': 'http://127.0.0.1:4173' } },
});
