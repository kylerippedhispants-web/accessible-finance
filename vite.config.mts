import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serveMoneyAI } from './scripts/serve-money-ai.mjs';

export default defineConfig({
  root: resolve(import.meta.dirname, 'planner-app'),
  envDir: import.meta.dirname,
  base: '/planner/',
  plugins: [
    react(),
    {
      name: 'shared-site-assets',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/.netlify/functions/planner-ai', (req, res) => {
          void serveMoneyAI(req, res, server.config.env, Boolean(server.config.server.https)).catch(() => {
            if (!res.headersSent) res.writeHead(503);
            res.end();
          });
        });
        // The Planner links directly to the site's Money AI privacy section.
        const sharedAssets = {
          'text/css; charset=utf-8': ['clarity.css', 'type-scale.css', 'site-language.css', 'site-region.css', 'site-polish.css'],
          'text/javascript; charset=utf-8': ['site-language.js', 'site-region.js', 'site-shell.js'],
          'text/html; charset=utf-8': ['privacy.html'],
          'image/png': ['Logo-256.png'],
          'image/jpeg': ['assets/flags/ca.jpg'],
          'image/webp': ['assets/cover-summit-924.webp', 'assets/cover-summit-1344.webp', 'assets/cover-summit-1816.webp'],
          'image/svg+xml': ['assets/flags/us.svg', 'assets/auth/google-signin-light.svg'],
        };
        for (const [contentType, files] of Object.entries(sharedAssets)) {
          for (const file of files) {
            server.middlewares.use('/' + file, (_request, response, next) => {
              const stream = createReadStream(resolve(import.meta.dirname, file));
              stream.on('open', () => {
                response.setHeader('Content-Type', contentType);
                stream.pipe(response);
              });
              stream.on('error', next);
              response.on('close', () => stream.destroy());
            });
          }
        }
        server.middlewares.use('/assets/fonts/', (request, response, next) => {
          const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
          if (!/^\/[\w.-]+\.(?:css|woff2)$/.test(pathname)) return next();
          const stream = createReadStream(resolve(import.meta.dirname, 'assets/fonts', pathname.slice(1)));
          response.setHeader('Content-Type', pathname.endsWith('.woff2') ? 'font/woff2' : 'text/css; charset=utf-8');
          response.setHeader('X-Content-Type-Options', 'nosniff');
          stream.on('error', () => {
            if (response.headersSent) response.destroy();
            else response.writeHead(404).end('Not found');
          });
          response.on('close', () => stream.destroy());
          stream.pipe(response);
        });
      },
    },
  ],
  build: {
    outDir: resolve(import.meta.dirname, 'dist/planner'),
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@supabase')) return 'supabase';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react';
          if (id.includes('node_modules/zod')) return 'validation';
          return undefined;
        },
      },
    },
  },
  test: {
    root: resolve(import.meta.dirname),
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
