import { defineConfig } from 'vite';

// base './' keeps every asset path relative, which itch.io's HTML5 hosting needs.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0,
    rollupOptions: { input: { main: 'index.html', models: 'models.html' } },   // the game + the 3D model gallery
  },
  server: { port: 5288, host: true },
});
