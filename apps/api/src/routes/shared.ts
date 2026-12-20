import { z } from 'zod';

export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Statuses students may see. Hidden and deleted resources are never public. */
export const PUBLIC_STATUSES = ['published', 'flagged'];

export const RESOURCE_TYPE_VALUES = ['past_question', 'textbook', 'lecture_note'] as const;

export const pageParams = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/** Escape LIKE wildcards in user-supplied search text. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Columns and joins shared by every resource listing. */
export const RESOURCE_SUMMARY_SELECT = `
  r.id,
  r.resource_name   as "name",
  r.resource_type   as "type",
  r.contributor_name as "contributorName",
  r.academic_year   as "academicYear",
  r.status,
  r.created_at      as "createdAt",
  c.id              as "courseId",
  c.course_code     as "courseCode",
  c.course_title    as "courseTitle",
  l.id              as "levelId",
  l.name            as "levelName",
  d.id              as "departmentId",
  d.name            as "departmentName",
  d.slug            as "departmentSlug",
  col.id            as "collegeId",
  col.name          as "collegeName",
  col.slug          as "collegeSlug",
  (select count(*)::int from resource_files f where f.resource_id = r.id) as "fileCount"`;

export const RESOURCE_SUMMARY_FROM = `
  from resources r
  join courses c      on c.id = r.course_id
  join departments d  on d.id = c.department_id
  join colleges col   on col.id = d.college_id
  join levels l       on l.id = r.level_id`;
