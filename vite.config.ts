import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('src/web'),
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': r('src/shared'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5174',
    },
  },
  build: {
    outDir: r('dist/web'),
    emptyOutDir: true,
  },
  test: {
    // Vitest config lives in vitest.config.ts; this app's vite config is web-only.
  },
} as never);
