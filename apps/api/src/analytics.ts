import type { Request } from 'express';
import { query } from './db.js';
import { visitorKey } from './anon.js';

export type EventName =
  | 'search'
  | 'resource_open'
  | 'document_view'
  | 'download'
  | 'upload_success'
  | 'upload_failed'
  | 'duplicate_rejected'
  | 'report_submitted'
  | 'page_visit';

/** Fire-and-forget; analytics must never break a user request. */
export function recordEvent(
  req: Request | null,
  event: EventName,
  opts: { resourceId?: string | null; meta?: Record<string, unknown> } = {},
): void {
  query('insert into analytics_events (event, resource_id, visitor_key, meta) values ($1, $2, $3, $4)', [
    event,
    opts.resourceId ?? null,
    req ? visitorKey(req) : null,
    opts.meta ? JSON.stringify(opts.meta) : null,
  ]).catch((err) => console.error('Analytics write failed:', err.message));
}
