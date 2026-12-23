import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'chrome74',
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false
  }
});
