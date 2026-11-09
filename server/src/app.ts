import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import path from 'node:path';
import fs from 'node:fs';
import rateLimit from 'express-rate-limit';
import { corsOrigins, env } from './config/env';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './lib/errors';
import { authenticate } from './middleware/auth';
import { prisma } from './lib/prisma';
import { authRouter } from './modules/auth.routes';
import { usersRouter } from './modules/users.routes';
import { categoriesRouter, suppliersRouter } from './modules/catalog.routes';
import { productsRouter } from './modules/products.routes';
import { inventoryRouter } from './modules/inventory.routes';
import { salesRouter } from './modules/sales.routes';
import { auditRouter, expensesRouter, notificationsRouter, settingsRouter } from './modules/admin.routes';
import { dashboardRouter, reportsRouter } from './modules/reports.routes';
import { uploadDir, uploadsRouter } from './modules/uploads.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: corsOrigins, credentials: false }));
  app.use(express.json({ limit: '1mb' }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      serializers: { req: (req) => ({ method: req.method, url: req.url }), res: (res) => ({ statusCode: res.statusCode }) },
    }),
  );

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.use('/uploads', express.static(uploadDir, { maxAge: '7d', fallthrough: false }));

  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.use('/api/auth', authRouter);

  // Everything below requires a valid JWT. Role checks live in each router.
  const api = express.Router();
  api.use(authenticate);
  api.use('/users', usersRouter);
  api.use('/categories', categoriesRouter);
  api.use('/suppliers', suppliersRouter);
  api.use('/products', productsRouter);
  api.use('/inventory', inventoryRouter);
  api.use('/sales', salesRouter);
  api.use('/expenses', expensesRouter);
  api.use('/reports', reportsRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/settings', settingsRouter);
  api.use('/audit-logs', auditRouter);
  api.use('/uploads', uploadsRouter);
  app.use('/api', api);
  app.use('/api', notFoundHandler);

  // Optionally serve the built React client (single-service deployment)
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (env.SERVE_CLIENT && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
