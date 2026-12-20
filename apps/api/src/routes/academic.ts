import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db.js';
import { AppError, handler } from '../errors.js';
import { PUBLIC_STATUSES, escapeLike, isUuid } from './shared.js';

export const academicRouter = Router();

const refClause = (ref: string, alias: string) =>
  isUuid(ref) ? `${alias}.id = $1::uuid` : `${alias}.slug = $1`;

academicRouter.get(
  '/colleges',
  handler(async (_req, res) => {
    const colleges = await query(
      `select c.id, c.name, c.slug,
              (select count(*)::int from departments d where d.college_id = c.id) as "departmentCount"
         from colleges c order by c.name`,
    );
    res.json({ colleges });
  }),
);

academicRouter.get(
  '/colleges/:collegeRef/departments',
  handler(async (req, res) => {
    const ref = String(req.params.collegeRef);
    const college = await queryOne(`select id, name, slug from colleges c where ${refClause(ref, 'c')}`, [ref]);
    if (!college) throw new AppError(404, 'college_not_found', 'We could not find this college.');
    const departments = await query(
      `select d.id, d.name, d.slug,
              (select count(*)::int from courses c where c.department_id = d.id and c.is_active) as "courseCount"
         from departments d where d.college_id = $1 order by d.name`,
      [college.id],
    );
    res.json({ college, departments });
  }),
);

/** Every level. The upload form offers all of them, because the first upload for a course creates the course. */
academicRouter.get(
  '/levels',
  handler(async (_req, res) => {
    res.json({ levels: await query('select id, name from levels order by sort_order') });
  }),
);

const levelsForDepartment = (departmentId: string) =>
  query(
    `select l.id, l.name,
            count(distinct c.id)::int as "courseCount"
       from levels l
       join course_levels cl on cl.level_id = l.id
       join courses c on c.id = cl.course_id and c.is_active and c.department_id = $1
      group by l.id, l.name, l.sort_order
      order by l.sort_order`,
    [departmentId],
  );

academicRouter.get(
  '/colleges/:collegeRef/departments/:departmentRef',
  handler(async (req, res) => {
    const collegeRef = String(req.params.collegeRef);
    const deptRef = String(req.params.departmentRef);
    const college = await queryOne(`select id, name, slug from colleges c where ${refClause(collegeRef, 'c')}`, [collegeRef]);
    if (!college) throw new AppError(404, 'college_not_found', 'We could not find this college.');
    const department = await queryOne(
      `select d.id, d.name, d.slug from departments d where d.college_id = $2 and ${refClause(deptRef, 'd')}`,
      [deptRef, college.id],
    );
    if (!department) throw new AppError(404, 'department_not_found', 'We could not find this department.');
    res.json({ college, department, levels: await levelsForDepartment(department.id) });
  }),
);

academicRouter.get(
  '/departments/:departmentId/levels',
  handler(async (req, res) => {
    const id = String(req.params.departmentId);
    if (!isUuid(id)) throw new AppError(404, 'department_not_found', 'We could not find this department.');
    const department = await queryOne('select id, name, slug from departments where id = $1', [id]);
    if (!department) throw new AppError(404, 'department_not_found', 'We could not find this department.');
    res.json({ department, levels: await levelsForDepartment(id) });
  }),
);

const courseListQuery = z.object({
  departmentId: z.string().uuid().optional(),
  levelId: z.coerce.number().int().optional(),
  q: z.string().trim().max(100).optional(),
});

academicRouter.get(
  '/courses',
  handler(async (req, res) => {
    const f = courseListQuery.parse(req.query);
    const params: unknown[] = [];
    const where = ['c.is_active'];
    if (f.departmentId) { params.push(f.departmentId); where.push(`c.department_id = $${params.length}`); }
    if (f.levelId) { params.push(f.levelId); where.push(`exists (select 1 from course_levels cl where cl.course_id = c.id and cl.level_id = $${params.length})`); }
    if (f.q) {
      params.push(`%${escapeLike(f.q)}%`);
      where.push(`(c.course_code ilike $${params.length} or c.course_title ilike $${params.length})`);
    }
    params.push(PUBLIC_STATUSES);
    const courses = await query(
      `select c.id, c.course_code as "code", c.course_title as "title",
              (select count(*)::int from resources r where r.course_id = c.id and r.status = any($${params.length}::resource_status[])) as "resourceCount"
         from courses c
        where ${where.join(' and ')}
        order by c.course_code limit 500`,
      params,
    );
    res.json({ courses });
  }),
);

academicRouter.get(
  '/courses/:courseId',
  handler(async (req, res) => {
    const id = String(req.params.courseId);
    if (!isUuid(id)) throw new AppError(404, 'course_not_found', 'We could not find this course.');
    const course = await queryOne(
      `select c.id, c.course_code as "code", c.course_title as "title", c.is_active as "isActive",
              d.id as "departmentId", d.name as "departmentName", d.slug as "departmentSlug",
              col.id as "collegeId", col.name as "collegeName", col.slug as "collegeSlug",
              coalesce((select json_agg(json_build_object('id', l.id, 'name', l.name) order by l.sort_order)
                          from course_levels cl join levels l on l.id = cl.level_id where cl.course_id = c.id), '[]'::json) as "levels"
         from courses c
         join departments d on d.id = c.department_id
         join colleges col on col.id = d.college_id
        where c.id = $1`,
      [id],
    );
    if (!course || !course.isActive) throw new AppError(404, 'course_not_found', 'We could not find this course.');
    res.json({ course });
  }),
);
