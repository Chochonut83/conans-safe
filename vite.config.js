import { defineConfig } from 'vite';

// Relative base so the same build works on GitHub Pages (/conans-safe/) and Firebase Hosting (/).
export default defineConfig({
  base: './',
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 800 },
});
