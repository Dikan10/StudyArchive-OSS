import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { AppError, handler } from '../errors.js';
import { cleanUpOnce } from '../services/cleanup.js';
import { purgeExpiredData } from '../services/retention.js';

export const maintenanceRouter = Router();

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * The scheduled job. Vercel Cron calls it once a day with "Authorization: Bearer <CRON_SECRET>". It clears out
 * abandoned uploads and enforces the retention schedule. Without a CRON_SECRET the job is switched off and the
 * address answers as if it did not exist.
 */
maintenanceRouter.get(
  '/internal/maintenance',
  handler(async (req, res) => {
    if (!config.cronSecret) throw new AppError(404, 'not_found', 'This endpoint does not exist.');
    const given = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!sameSecret(given, config.cronSecret)) throw new AppError(401, 'unauthorised', 'This request is not allowed.');
    const cleanup = await cleanUpOnce();
    const purged = await purgeExpiredData();
    res.set('Cache-Control', 'no-store').json({ ok: true, cleanup, purged });
  }),
);
