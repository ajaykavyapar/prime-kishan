import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import type { DbClient } from './db.js';
import { createAuthRouter } from './routes/auth.js';
import { createBusinessesRouter } from './routes/businesses.js';
import { createDocumentsRouter } from './routes/documents.js';
import { createItemsRouter } from './routes/items.js';
import { createOperationsRouter } from './routes/operations.js';
import { createPartiesRouter } from './routes/parties.js';

export function createApp(db: DbClient): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  app.use(
    cors({
      origin:
        !corsOrigin || corsOrigin === '*'
          ? true
          : corsOrigin.split(',').map((s) => s.trim()).filter(Boolean),
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'vyaparcloud-api',
      dbDialect: db.dialect,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/businesses', createBusinessesRouter(db));
  app.use('/api/businesses/:businessId/parties', createPartiesRouter(db));
  app.use('/api/businesses/:businessId/items', createItemsRouter(db));
  app.use('/api/businesses/:businessId/documents', createDocumentsRouter(db));
  app.use('/api/businesses/:businessId', createOperationsRouter(db));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built frontend PWA in production / unified cloud deployment / Electron desktop app
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidateDistPaths = [
    process.env.VYAPAR_CLIENT_DIST ? path.resolve(process.env.VYAPAR_CLIENT_DIST) : '',
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(currentDir, '../../client/dist'),
    path.resolve(currentDir, '../../../client/dist'),
    path.resolve(currentDir, '../../../../client/dist'),
  ].filter(Boolean);
  const clientDistDir = candidateDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));

  if (clientDistDir) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || /\.[^/]+$/.test(req.path)) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : typeof err === 'object' &&
            err !== null &&
            typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (status >= 500) {
      console.error('[API Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}
