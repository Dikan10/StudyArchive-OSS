import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config.js';
import { AppError, errorHandler, handler } from './errors.js';
import { academicRouter } from './routes/academic.js';
import { adminRouter } from './routes/admin.js';
import { reportsRouter } from './routes/reports.js';
import { resourcesRouter } from './routes/resources.js';
import { searchRouter } from './routes/search.js';
import { uploadsRouter } from './routes/uploads.js';
import { maintenanceRouter } from './routes/maintenance.js';
import { pool } from './db.js';
import { PostgresRateLimitStore } from './rateLimitStore.js';

/**
 * A rate limit. The ones that protect uploads, reports and sign-in pass a `scope` and count in the database, so the
 * limit holds across server instances (on Vercel, memory is not shared and instances come and go). The general limit
 * has no scope and counts in memory: it is only a brake on floods, and it costs no database call per request.
 * If the database cannot be reached the request is let through rather than refused.
 */
const limiter = (windowMs: number, limit: number, message: string, scope?: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(scope ? { store: new PostgresRateLimitStore(scope), passOnStoreError: true } : {}),
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'rate_limited', message } });
    },
  });

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || config.corsOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-Anon-Id'],
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(limiter(60_000, config.rateLimit.generalPerMinute, 'Too many requests. Wait a minute and try again.'));

  // Wrapped in handler() so a failure becomes a 503 answer. Unwrapped, an error in an async Express 4 route is an
  // unhandled rejection, which stops a long-running server and leaves the request hanging on a serverless one.
  const health = handler(async (_req, res) => {
    await pool.query('select 1').catch(() => { throw new AppError(503, 'unhealthy', 'Database unavailable.'); });
    res.json({ ok: true });
  });
  app.get('/health', health);

  const api = express.Router();
  api.use('/uploads/initiate', limiter(3_600_000, config.rateLimit.uploadsPerHour, 'You have started too many uploads. Try again in an hour.', 'upload-start'));
  api.use('/uploads/:uploadId/complete', limiter(3_600_000, config.rateLimit.uploadsPerHour * 4, 'Too many upload checks. Try again later.', 'upload-check'));
  api.use('/resources/:resourceId/reports', limiter(3_600_000, config.rateLimit.reportsPerHour, 'You have sent too many reports. Try again in an hour.', 'report'));
  api.use('/admin/login', limiter(15 * 60_000, config.rateLimit.adminLoginPer15Min, 'Too many sign-in attempts. Wait 15 minutes and try again.', 'admin-login'));
  // Changing a password asks for the current one, so someone holding a stolen session could try to guess it here.
  api.use('/admin/password', limiter(15 * 60_000, config.rateLimit.adminLoginPer15Min, 'Too many attempts. Wait 15 minutes and try again.', 'admin-password'));

  api.get('/health', health); // on Vercel only /api reaches this service, so the check is reachable here too
  api.use(maintenanceRouter);
  api.use(academicRouter);
  api.use(searchRouter);
  api.use(resourcesRouter);
  api.use(reportsRouter);
  api.use(uploadsRouter);
  api.use(adminRouter);
  app.use('/api', api);

  app.use((_req, _res, next) => next(new AppError(404, 'not_found', 'This endpoint does not exist.')));
  app.use(errorHandler);
  return app;
}
