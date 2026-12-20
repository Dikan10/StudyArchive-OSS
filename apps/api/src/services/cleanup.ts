import { query } from '../db.js';
import { tryDeleteObjects } from '../storage.js';
import { expireStaleUploads } from './uploads.js';

/** Retries deletions that failed earlier so orphaned objects never accumulate. */
async function retryOrphans(): Promise<number> {
  const rows = await query<{ storage_key: string }>(
    'select storage_key from orphaned_objects where deleted_at is null order by created_at limit 500',
  );
  if (rows.length === 0) return 0;
  const failed = new Set(await tryDeleteObjects(rows.map((r) => r.storage_key)));
  const done = rows.map((r) => r.storage_key).filter((k) => !failed.has(k));
  if (done.length > 0) {
    await query('update orphaned_objects set deleted_at = now() where storage_key = any($1::text[])', [done]);
  }
  return done.length;
}

/** One round of clean-up. Errors are thrown, so a scheduled run that fails is reported as failed. */
export async function cleanUpOnce(): Promise<{ expiredUploads: number; removedOrphans: number }> {
  const expired = await expireStaleUploads();
  const removed = await retryOrphans();
  if (expired || removed) console.log(`Cleanup: expired ${expired} uploads, removed ${removed} orphaned objects`);
  return { expiredUploads: expired, removedOrphans: removed };
}

/** The same round for the timer, which must never crash the server: failures are logged and the next round tries again. */
export async function runCleanup(): Promise<void> {
  try {
    await cleanUpOnce();
  } catch (err) {
    console.error('Cleanup failed:', (err as Error).message);
  }
}

export function startCleanupJob(intervalMs = 10 * 60 * 1000): NodeJS.Timeout {
  void runCleanup();
  const timer = setInterval(() => void runCleanup(), intervalMs);
  timer.unref();
  return timer;
}
