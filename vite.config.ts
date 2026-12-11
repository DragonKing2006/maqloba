import { defineConfig } from 'vite';

// base './' keeps every asset path relative, which itch.io's HTML5 hosting needs.
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  server: { port: 5288, host: true },
});
