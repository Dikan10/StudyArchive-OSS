import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db.js';
import { AppError, handler } from '../errors.js';
import { recordEvent } from '../analytics.js';
import {
  PUBLIC_STATUSES,
  RESOURCE_SUMMARY_FROM,
  RESOURCE_SUMMARY_SELECT,
  RESOURCE_TYPE_VALUES,
  escapeLike,
  pageParams,
} from './shared.js';

export const searchRouter = Router();

const searchQuery = pageParams.extend({
  q: z.string().trim().max(100).optional().default(''),
  type: z.enum(RESOURCE_TYPE_VALUES).optional(),
});

/** "questions" -> "question", so plural words still match the type label. */
const singular = (t: string) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);

/**
 * The closest courses and resources when nothing matches exactly: a typo, a missing letter, another spelling.
 * pg_trgm compares the three-letter pieces of two texts, so "Data Strucures" is still near "Data Structures".
 * Only used when the exact search finds nothing, so it never changes a result that already works.
 */
async function closestMatches(q: string) {
  const courseScore = `greatest(similarity(c.course_title, $1), word_similarity($1, c.course_title),
                               similarity(replace(c.course_code, ' ', ''), replace($1, ' ', '')))`;
  const courses = await query(
    `select c.id, c.course_code as "code", c.course_title as "title", d.name as "departmentName",
            (select count(*)::int from resources r where r.course_id = c.id and r.status = any($2::resource_status[])) as "resourceCount"
       from courses c join departments d on d.id = c.department_id
      where c.is_active and ${courseScore} >= $3
      order by ${courseScore} desc, c.course_code
      limit 5`,
    [q, PUBLIC_STATUSES, 0.4],
  );
  const resourceScore = `greatest(similarity(r.resource_name, $1), word_similarity($1, r.resource_name))`;
  const resources = await query(
    `select ${RESOURCE_SUMMARY_SELECT} ${RESOURCE_SUMMARY_FROM}
      where r.status = any($2::resource_status[]) and ${resourceScore} >= $3
      order by ${resourceScore} desc, r.created_at desc
      limit 5`,
    [q, PUBLIC_STATUSES, 0.45],
  );
  return { courses, resources };
}

/**
 * Searches course code, course title, resource name and resource type.
 * Every word must match at least one of those fields, so "csc 101 past question" works.
 */
searchRouter.get(
  '/search',
  handler(async (req, res) => {
    const { q, type, page, pageSize } = searchQuery.parse(req.query);
    const tokens = q.split(/\s+/).filter(Boolean).slice(0, 8);
    if (tokens.length === 0 && !type) {
      throw new AppError(400, 'query_required', 'Enter a course code, course title or resource name to search.');
    }

    const params: unknown[] = [PUBLIC_STATUSES];
    const where = ['r.status = any($1::resource_status[])'];
    if (type) { params.push(type); where.push(`r.resource_type = $${params.length}`); }

    for (const token of tokens) {
      params.push(`%${escapeLike(token)}%`);
      const like = `$${params.length}`;
      params.push(`%${escapeLike(singular(token.toLowerCase()))}%`);
      const typeLike = `$${params.length}`;
      where.push(
        `(replace(c.course_code, ' ', '') ilike replace(${like}, ' ', '')
          or c.course_title ilike ${like}
          or r.resource_name ilike ${like}
          or replace(r.resource_type::text, '_', ' ') ilike ${typeLike})`,
      );
    }
    const whereSql = where.join(' and ');

    const total = (await queryOne<{ n: number }>(`select count(*)::int as n ${RESOURCE_SUMMARY_FROM} where ${whereSql}`, params))!.n;
    const exact = tokens.length ? tokens.join('').toLowerCase() : '';
    const items = await query(
      `select ${RESOURCE_SUMMARY_SELECT} ${RESOURCE_SUMMARY_FROM}
        where ${whereSql}
        order by (lower(replace(c.course_code, ' ', '')) = ${`$${params.length + 1}`}) desc, r.created_at desc
        limit ${pageSize} offset ${(page - 1) * pageSize}`,
      [...params, exact],
    );

    // Courses that match the words, so a course with no resources yet is still findable.
    let courses: unknown[] = [];
    if (tokens.length && page === 1) {
      const cParams: unknown[] = [];
      const cWhere = ['c.is_active'];
      for (const token of tokens) {
        cParams.push(`%${escapeLike(token)}%`);
        const like = `$${cParams.length}`;
        cWhere.push(`(replace(c.course_code, ' ', '') ilike replace(${like}, ' ', '') or c.course_title ilike ${like})`);
      }
      cParams.push(PUBLIC_STATUSES);
      courses = await query(
        `select c.id, c.course_code as "code", c.course_title as "title", d.name as "departmentName",
                (select count(*)::int from resources r where r.course_id = c.id and r.status = any($${cParams.length}::resource_status[])) as "resourceCount"
           from courses c join departments d on d.id = c.department_id
          where ${cWhere.join(' and ')}
          order by c.course_code limit 5`,
        cParams,
      );
    }

    // Nothing matched: offer the closest courses and resources, so a typo still leads somewhere.
    const suggestions =
      tokens.length > 0 && q.length >= 3 && page === 1 && total === 0 && courses.length === 0
        ? await closestMatches(q)
        : { courses: [], resources: [] };

    recordEvent(req, 'search', { meta: { hasType: !!type, results: total } });
    res.set('Cache-Control', 'no-store').json({ query: q, type: type ?? null, courses, items, total, page, pageSize, suggestions });
  }),
);
