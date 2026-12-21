import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { loadConfig } from './config/env.js';
import { createDemoStore } from './store/demoStore.js';
import { createFoodDiscoveryService } from './providers/food/foodDiscovery.js';
import { createApiRouter } from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STATIC_DIR = path.resolve(__dirname, '../../client/dist');

/**
 * Express app factory with injectable config, store, and foodDiscovery provider
 * so every automated test gets an isolated in-memory server with zero external calls.
 */
export function createApp({
  config = loadConfig(process.env),
  store = createDemoStore({initialScene:config.foodProvider==='mock'?'one-more':'plan-dinner'}),
  foodDiscovery = null,
  staticDir = DEFAULT_STATIC_DIR,
} = {}) {
  const discovery = foodDiscovery || createFoodDiscoveryService({ config, store });
  const sseClients = new Set();

  const app = express();
  app.disable('x-powered-by');

  // Basic security headers for local app
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  // Malformed JSON error handler
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({
        ok: false,
        error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({
        ok: false,
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeded 64 KB limit.' },
      });
    }
    return next(err);
  });

  // API routes (always mounted before static / SPA fallback)
  app.use('/api', createApiRouter({ config, store, foodDiscovery: discovery, sseClients }));

  // Production static files + SPA fallback when client/dist exists
  if (fs.existsSync(staticDir) && fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/') || req.path === '/api') {
        return res.status(404).json({
          ok: false,
          error: { code: 'API_NOT_FOUND', message: 'API endpoint not found.' },
        });
      }
      return res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // Fallback error handler (never leaks raw stacks)
  app.use((_err, _req, res, _next) => {
    return res.status(500).json({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' },
    });
  });

  async function shutdown() {
    for (const client of sseClients) {
      clearInterval(client.heartbeat);
      client.unsubscribe();
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await discovery.close?.();
  }

  return { app, store, foodDiscovery: discovery, config, shutdown };
}
