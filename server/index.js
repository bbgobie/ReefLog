import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createDatabase } from './db.js';
import { createBackupManager } from './backups.js';
import { createApiRouter } from './app.js';
import { mountMcpRoutes } from './mcp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export function createServer({ dbPath, backupDirectory, photoDirectory, apiKey = process.env.REEFLOG_API_KEY } = {}) {
  const store = createDatabase(dbPath, { photoDirectory });
  const backups = createBackupManager(store, { backupDirectory });
  const closeStore = store.close;
  store.close = () => {
    backups.close();
    closeStore();
  };
  const app = express();

  app.use(express.json({ limit: '2mb' }));

  // Simple CORS middleware for local LAN / AI clients / dev
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-API-Key, Mcp-Session-Id'
    );
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  const authMiddleware = (req, res, next) => {
    if (!apiKey) return next();
    if (req.path === '/health' || req.path === '/api/health') return next();
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim();
    const headerKey = req.headers['x-api-key'];
    if (bearer === apiKey || headerKey === apiKey) {
      return next();
    }
    return res.status(401).json({ error: 'Unauthorized: invalid or missing API key' });
  };

  app.use('/api', authMiddleware, createApiRouter(store, backups));
  mountMcpRoutes(app, store, authMiddleware);

  // Serve production frontend if built
  const distDir = path.join(rootDir, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        return next();
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const { app, store } = createServer();

  const server = app.listen(port, host, () => {
    console.log(`ReefLog listening on http://${host}:${port}`);
    console.log(`MCP Streamable HTTP endpoint: http://${host}:${port}/mcp`);
  });

  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
