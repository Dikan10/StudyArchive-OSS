import type { PoolClient } from 'pg';
import { z } from 'zod';
import { config } from '../config.js';
import { isUniqueViolation, tx } from '../db.js';
import { AppError } from '../errors.js';

export const REPORT_REASONS = [
  'incorrect_document',
  'wrong_course_categorization',
  'duplicate_resource',
  'inappropriate_content',
  'other',
] as const;

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS, { errorMap: () => ({ message: 'Choose a reason for your report.' }) }),
  description: z.string().trim().max(500, 'Use 500 characters or fewer.').optional().nullable(),
});

export async function getThresholds(c: PoolClient): Promise<{ flag: number; hide: number }> {
  const { rows } = await c.query(`select key, value from app_settings where key in ('report_flag_threshold', 'report_hide_threshold')`);
  const get = (key: string, fallback: number) => {
    const v = Number(rows.find((r) => r.key === key)?.value);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    flag: get('report_flag_threshold', config.reports.flagThreshold),
    hide: get('report_hide_threshold', config.reports.hideThreshold),
  };
}

/**
 * Records a report and applies the threshold workflow. Reports never delete
 * anything: they can only move a resource published -> flagged -> temporarily hidden.
 */
export async function submitReport(
  resourceId: string,
  anonymousKey: string,
  input: z.infer<typeof reportSchema>,
): Promise<void> {
  try {
    await tx(async (c) => {
      const { rows } = await c.query('select id, status from resources where id = $1 for update', [resourceId]);
      const resource = rows[0];
      if (!resource || (resource.status !== 'published' && resource.status !== 'flagged')) {
        throw new AppError(404, 'resource_not_found', 'This resource is not available.');
      }

      await c.query(
        'insert into reports (resource_id, reason, description, anonymous_report_key) values ($1, $2, $3, $4)',
        [resourceId, input.reason, input.description || null, anonymousKey],
      );

      // Qualifying reports: distinct anonymous keys that admins have not dismissed or resolved.
      const count = (
        await c.query(
          `select count(distinct anonymous_report_key)::int as n from reports
            where resource_id = $1 and status in ('new', 'reviewed')`,
          [resourceId],
        )
      ).rows[0].n as number;

      const { flag, hide } = await getThresholds(c);
      let next = resource.status as string;
      if (count >= hide) next = 'temporarily_hidden';
      else if (count >= flag && resource.status === 'published') next = 'flagged';

      await c.query('update resources set report_count = $2, status = $3 where id = $1', [resourceId, count, next]);

      if (next !== resource.status) {
        await c.query(
          `insert into admin_actions (resource_id, admin_id, action, reason) values ($1, null, $2, $3)`,
          [
            resourceId,
            next === 'flagged' ? 'flag' : 'hide',
            `Automatic: ${count} qualifying reports reached the ${next === 'flagged' ? 'warning' : 'hiding'} threshold.`,
          ],
        );
      }
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError(409, 'already_reported', 'You have already reported this resource.');
    }
    throw err;
  }
}
