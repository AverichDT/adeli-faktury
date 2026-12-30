import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Base path for the built app. Local builds (start.cmd) stay at `/`, while the
 * GitHub Pages deployment sets `VITE_BASE=/<repository>/`.
 */
function resolveBase(): string {
  const raw = process.env.VITE_BASE?.trim() || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export default defineConfig({
  base: resolveBase(),
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
