import { defineConfig } from 'vite';

// Hasil build ditulis ke ../jadi-kuda (folder yang disajikan GitHub Pages dari branch main).
// base './' supaya hasil build bisa dipasang di GitHub Pages (sub-path) tanpa ubah apa-apa.
export default defineConfig({
  base: './',
  build: { outDir: '../jadi-kuda', emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 900 },
});
