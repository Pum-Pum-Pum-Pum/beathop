import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';

function cspPlugin(): Plugin {
  let isBuild = false;
  return {
    name: 'beathop-csp',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    transformIndexHtml(html) {
      const csp = isBuild
        ? [
            "default-src 'self'",
            "script-src 'self'",
            "connect-src 'self' https://accounts.spotify.com https://api.spotify.com",
            "img-src 'self' data:",
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
          ].join('; ')
        : [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",
            "connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:* https://accounts.spotify.com https://api.spotify.com",
            "img-src 'self' data:",
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
          ].join('; ');

      let out = html.replace(
        '<!-- BEATHOP_CSP -->',
        `<meta http-equiv="Content-Security-Policy" content="${csp}" />`
      );
      if (!isBuild) {
        out = out.replace(
          '<!-- BEATHOP_HEAD -->',
          `<title>BeatHop — Free Spotify Library &amp; Playlist Transfer Tool</title>`
        );
      }
      return out;
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss(), cspPlugin()],
  build: {
    assetsInlineLimit: 0,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    clearMocks: true,
  },
});
