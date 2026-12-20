import { queryOne } from '../db.js';

/** Runs a delete and returns how many rows it removed, without sending the rows back. */
async function removed(deleteSql: string): Promise<number> {
  return (await queryOne<{ n: number }>(`with gone as (${deleteSql} returning 1) select count(*)::int as n from gone`))!.n;
}

/**
 * The retention schedule the university confirmed (README, "Privacy and data retention"), enforced. It runs from the
 * scheduled maintenance job. The administrators' action log, resources and their files are not touched here.
 */
export async function purgeExpiredData() {
  return {
    // Reports: 12 months after review.
    reports: await removed(`delete from reports where reviewed_at is not null and reviewed_at < now() - interval '12 months'`),
    // Visitor keys live in the activity records: 13 months.
    activityRecords: await removed(`delete from analytics_events where created_at < now() - interval '13 months'`),
    // Upload sessions that failed or expired (their file records go with them): 30 days.
    uploadSessions: await removed(`delete from upload_sessions where status in ('failed', 'expired') and created_at < now() - interval '30 days'`),
    // Request counters for the rate limits, an hour after their window ended.
    rateLimitCounters: await removed(`delete from rate_limit_hits where reset_at < now() - interval '1 hour'`),
  };
}
