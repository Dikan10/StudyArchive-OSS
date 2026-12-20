import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { isUniqueViolation, query, queryOne, tx } from '../db.js';
import { COURSE_KEY_SQL, courseCodeKey, isPlausibleCourseCode, normalizeCourseCode, normalizeCourseTitle } from '../courseCode.js';
import { AppError, handler } from '../errors.js';
import { ADMIN_COOKIE, hashPassword, requireAdmin, requireOwner, signAdminToken, verifyPassword } from '../auth.js';
import { deleteObjects, presignRead } from '../storage.js';
import { slugify } from '../slug.js';
import { RESOURCE_SUMMARY_FROM, RESOURCE_SUMMARY_SELECT, isUuid, pageParams } from './shared.js';

export const adminRouter = Router();

const cookieOptions = () => ({
  httpOnly: true,
  secure: config.cookie.secure,
  sameSite: config.cookie.sameSite,
  path: '/',
});

// A throwaway hash so unknown emails take as long to reject as wrong passwords.
const dummyHash = hashPassword('not-a-real-password');

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.').max(200),
});

adminRouter.post(
  '/admin/login',
  handler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const admin = await queryOne<{ id: string; email: string; password_hash: string; role: string; is_active: boolean }>(
      'select id, email, password_hash, role, is_active from admins where email = $1',
      [email],
    );
    const ok = await verifyPassword(password, admin?.password_hash ?? (await dummyHash));
    if (!admin || !admin.is_active || !ok) {
      throw new AppError(401, 'invalid_credentials', 'The email or password is incorrect.');
    }
    res.cookie(ADMIN_COOKIE, signAdminToken(admin.id), {
      ...cookieOptions(),
      maxAge: config.cookie.sessionHours * 3600 * 1000,
    });
    res.json({ admin: { id: admin.id, email: admin.email, role: admin.role } });
  }),
);

adminRouter.post('/admin/logout', (_req, res) => {
  res.clearCookie(ADMIN_COOKIE, cookieOptions()).json({ ok: true });
});

// Everything below requires an authenticated, authorised administrator.
adminRouter.use('/admin', requireAdmin);

adminRouter.get('/admin/me', (req, res) => {
  res.json({ admin: req.admin });
});

/** Every college with its departments, for the Departments page. */
adminRouter.get(
  '/admin/colleges',
  handler(async (_req, res) => {
    const colleges = await query(
      `select c.id, c.name, c.slug,
              coalesce((select json_agg(json_build_object(
                                'id', d.id, 'name', d.name, 'slug', d.slug,
                                'courseCount', (select count(*)::int from courses x where x.department_id = d.id and x.is_active))
                              order by d.name)
                          from departments d where d.college_id = c.id), '[]'::json) as "departments"
         from colleges c order by c.name`,
    );
    res.set('Cache-Control', 'no-store').json({ colleges });
  }),
);

const departmentSchema = z.object({
  collegeId: z.string().uuid('Choose a college.'),
  name: z.string().trim().min(3, 'Enter at least 3 characters.').max(120, 'Use 120 characters or fewer.'),
});

/** Adds a department under a college. The public pages read the database, so it appears straight away. */
adminRouter.post(
  '/admin/departments',
  handler(async (req, res) => {
    const input = departmentSchema.parse(req.body);
    const name = input.name.replace(/\s+/g, ' ');
    const slug = slugify(name);
    if (!slug) {
      throw new AppError(400, 'validation_failed', 'Some details need fixing.', { fields: { name: 'Use letters or numbers in the name.' } });
    }
    const college = await queryOne<{ id: string; name: string }>('select id, name from colleges where id = $1', [input.collegeId]);
    if (!college) throw new AppError(404, 'college_not_found', 'We could not find this college.');

    const duplicate = () =>
      new AppError(409, 'department_exists', `${college.name} already has a department called “${name}”.`, {
        fields: { name: 'This department already exists.' },
      });
    // Same name in another case, or a name that would get the same web address, counts as a duplicate.
    if (await queryOne('select 1 from departments where college_id = $1 and (lower(name) = lower($2) or slug = $3)', [college.id, name, slug])) {
      throw duplicate();
    }
    try {
      const department = await queryOne(
        'insert into departments (college_id, name, slug) values ($1, $2, $3) returning id, name, slug',
        [college.id, name, slug],
      );
      res.status(201).json({ department: { ...department, courseCount: 0 } });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw duplicate(); // another administrator added it a moment ago
      throw err;
    }
  }),
);

/* ------------------------------ Corrections ------------------------------ */
// Names can be corrected after the fact. The web address of a college or department does not change when its name
// does, so links people have already shared keep working. Like adding a department, these are not in the action history.

const renameSchema = z.object({
  name: z.string().trim().min(3, 'Enter at least 3 characters.').max(120, 'Use 120 characters or fewer.'),
});

/** Spaces tidied; a name with no letters or numbers is refused. */
function tidyName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ');
  if (!slugify(name)) {
    throw new AppError(400, 'validation_failed', 'Some details need fixing.', { fields: { name: 'Use letters or numbers in the name.' } });
  }
  return name;
}

const requireId = (raw: unknown, code: string, message: string) => {
  const id = String(raw);
  if (!isUuid(id)) throw new AppError(404, code, message);
  return id;
};

adminRouter.patch(
  '/admin/colleges/:id',
  handler(async (req, res) => {
    const id = requireId(req.params.id, 'college_not_found', 'We could not find this college.');
    const name = tidyName(renameSchema.parse(req.body).name);
    // Another college with this name, in any case. The college's own name is excluded, so a change of case alone is allowed.
    if (await queryOne('select 1 from colleges where lower(name) = lower($1) and id <> $2', [name, id])) {
      throw new AppError(409, 'college_exists', `There is already a college called “${name}”.`, { fields: { name: 'This college already exists.' } });
    }
    const college = await queryOne('update colleges set name = $2, updated_at = now() where id = $1 returning id, name, slug', [id, name]);
    if (!college) throw new AppError(404, 'college_not_found', 'We could not find this college.');
    res.json({ college });
  }),
);

adminRouter.patch(
  '/admin/departments/:id',
  handler(async (req, res) => {
    const id = requireId(req.params.id, 'department_not_found', 'We could not find this department.');
    const name = tidyName(renameSchema.parse(req.body).name);
    const current = await queryOne<{ college_id: string; college_name: string }>(
      'select d.college_id, c.name as college_name from departments d join colleges c on c.id = d.college_id where d.id = $1',
      [id],
    );
    if (!current) throw new AppError(404, 'department_not_found', 'We could not find this department.');
    const duplicate = () =>
      new AppError(409, 'department_exists', `${current.college_name} already has a department called “${name}”.`, {
        fields: { name: 'This department already exists.' },
      });
    if (await queryOne('select 1 from departments where college_id = $1 and lower(name) = lower($2) and id <> $3', [current.college_id, name, id])) {
      throw duplicate();
    }
    try {
      const department = await queryOne('update departments set name = $2, updated_at = now() where id = $1 returning id, name, slug', [id, name]);
      res.json({ department });
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicate(); // another administrator took the name a moment ago
      throw err;
    }
  }),
);

/** The courses of one department, switched off or not, for the Courses page. */
adminRouter.get(
  '/admin/courses',
  handler(async (req, res) => {
    const { departmentId } = z.object({ departmentId: z.string().uuid('Choose a department.') }).parse(req.query);
    const courses = await query(
      `select c.id, c.course_code as "code", c.course_title as "title", c.is_active as "isActive",
              (select count(*)::int from resources r where r.course_id = c.id and r.status <> 'deleted') as "resourceCount",
              coalesce((select json_agg(l.name order by l.sort_order)
                          from course_levels cl join levels l on l.id = cl.level_id where cl.course_id = c.id), '[]'::json) as "levels"
         from courses c where c.department_id = $1 order by c.course_code`,
      [departmentId],
    );
    res.set('Cache-Control', 'no-store').json({ courses });
  }),
);

const courseEditSchema = z
  .object({
    code: z.string().trim().min(1, 'Enter the course code, for example CSC 101.').max(40, 'Use 40 characters or fewer.').optional(),
    title: z.string().trim().min(3, 'Enter the course title (at least 3 characters).').max(200, 'Use 200 characters or fewer.').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.code === undefined && v.title === undefined) {
      ctx.addIssue({ code: 'custom', path: ['title'], message: 'Change the code or the title.' });
    }
    if (v.code !== undefined && !isPlausibleCourseCode(v.code)) {
      ctx.addIssue({ code: 'custom', path: ['code'], message: 'Enter the course code, for example CSC 101.' });
    }
  });

adminRouter.patch(
  '/admin/courses/:id',
  handler(async (req, res) => {
    const id = requireId(req.params.id, 'course_not_found', 'We could not find this course.');
    const input = courseEditSchema.parse(req.body);
    const code = input.code === undefined ? null : normalizeCourseCode(input.code);
    const title = input.title === undefined ? null : normalizeCourseTitle(input.title);
    const current = await queryOne<{ department_id: string }>('select department_id from courses where id = $1', [id]);
    if (!current) throw new AppError(404, 'course_not_found', 'We could not find this course.');
    const duplicate = () =>
      new AppError(409, 'course_exists', `This department already has a course with the code ${code}.`, {
        fields: { code: 'This course code already exists in the department.' },
      });
    // Another course with the same code, however it is spelt (CSC101 is CSC 101).
    if (code && (await queryOne(`select 1 from courses where department_id = $1 and ${COURSE_KEY_SQL} = $2 and id <> $3`, [current.department_id, courseCodeKey(code), id]))) {
      throw duplicate();
    }
    try {
      const course = await queryOne(
        `update courses set course_code = coalesce($2, course_code), course_title = coalesce($3, course_title), updated_at = now()
          where id = $1 returning id, course_code as "code", course_title as "title"`,
        [id, code, title],
      );
      res.json({ course });
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicate();
      throw err;
    }
  }),
);

const listQuery = pageParams.extend({
  status: z.enum(['needs_review', 'flagged', 'temporarily_hidden', 'published', 'deleted', 'reported']).default('needs_review'),
});

adminRouter.get(
  '/admin/resources',
  handler(async (req, res) => {
    const { status, page, pageSize } = listQuery.parse(req.query);
    let where: string;
    switch (status) {
      case 'needs_review': where = `r.status in ('flagged', 'temporarily_hidden')`; break;
      case 'reported': where = `r.status = 'published' and r.report_count > 0`; break;
      default: where = `r.status = '${status}'`; // value is constrained by the enum above
    }
    const total = (await queryOne<{ n: number }>(`select count(*)::int as n from resources r where ${where}`))!.n;
    const items = await query(
      `select ${RESOURCE_SUMMARY_SELECT},
              r.report_count as "reportCount",
              coalesce((select json_object_agg(reason, n) from (
                 select reason, count(*)::int as n from reports rp
                  where rp.resource_id = r.id and rp.status in ('new', 'reviewed') group by reason) x), '{}'::json) as "reasons"
         ${RESOURCE_SUMMARY_FROM}
        where ${where}
        order by r.report_count desc, r.updated_at desc
        limit ${pageSize} offset ${(page - 1) * pageSize}`,
    );
    res.json({ items, total, page, pageSize });
  }),
);

const requireResourceId = (raw: unknown) => {
  const id = String(raw);
  if (!isUuid(id)) throw new AppError(404, 'resource_not_found', 'We could not find this resource.');
  return id;
};

adminRouter.get(
  '/admin/resources/:resourceId',
  handler(async (req, res) => {
    const id = requireResourceId(req.params.resourceId);
    const resource = await queryOne(
      `select ${RESOURCE_SUMMARY_SELECT}, r.report_count as "reportCount" ${RESOURCE_SUMMARY_FROM} where r.id = $1`,
      [id],
    );
    if (!resource) throw new AppError(404, 'resource_not_found', 'We could not find this resource.');

    const fileRows = await query<{ id: string; storage_key: string; original_file_name: string; mime_type: string; file_size: number; page_order: number }>(
      'select id, storage_key, original_file_name, mime_type, file_size, page_order from resource_files where resource_id = $1 order by page_order',
      [id],
    );
    // Admins inspect hidden resources through short-lived storage URLs.
    const files = await Promise.all(
      fileRows.map(async (f) => ({
        id: f.id,
        pageOrder: f.page_order,
        fileName: f.original_file_name,
        mimeType: f.mime_type,
        size: f.file_size,
        viewPath: await presignRead(f.storage_key, { disposition: 'inline', fileName: f.original_file_name, mimeType: f.mime_type }),
      })),
    );
    const reports = await query(
      `select id, reason, description, status, created_at as "createdAt", reviewed_at as "reviewedAt"
         from reports where resource_id = $1 order by created_at desc`,
      [id],
    );
    const actions = await query(
      `select a.id, a.action, a.reason, a.created_at as "createdAt", ad.email as "adminEmail"
         from admin_actions a left join admins ad on ad.id = a.admin_id
        where a.resource_id = $1 order by a.created_at desc`,
      [id],
    );
    res.set('Cache-Control', 'no-store').json({ resource: { ...resource, files }, reports, actions });
  }),
);

const actionSchema = z.object({
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500, 'Use 500 characters or fewer.'),
});

type AdminAction = 'hide' | 'restore' | 'delete';

const TRANSITIONS: Record<AdminAction, { from: string[]; to: string; reports: string }> = {
  hide: { from: ['published', 'flagged'], to: 'temporarily_hidden', reports: 'reviewed' },
  restore: { from: ['flagged', 'temporarily_hidden'], to: 'published', reports: 'dismissed' },
  delete: { from: ['published', 'flagged', 'temporarily_hidden'], to: 'deleted', reports: 'resolved' },
};

async function applyAction(adminId: string, resourceId: string, action: AdminAction, reason: string) {
  const rule = TRANSITIONS[action];
  const storageKeys = await tx(async (c) => {
    const { rows } = await c.query('select status, download_pdf_key from resources where id = $1 for update', [resourceId]);
    const current = rows[0];
    if (!current) throw new AppError(404, 'resource_not_found', 'We could not find this resource.');
    if (!rule.from.includes(current.status)) {
      throw new AppError(409, 'invalid_transition', `This resource is ${current.status.replace('_', ' ')}, so it cannot be ${action === 'hide' ? 'hidden' : action === 'restore' ? 'restored' : 'deleted'}.`);
    }

    const resetCount = action === 'restore' || action === 'delete';
    await c.query(
      `update resources set status = $2, report_count = case when $3 then 0 else report_count end,
              download_pdf_key = case when $4 then null else download_pdf_key end where id = $1`,
      [resourceId, rule.to, resetCount, action === 'delete'],
    );
    await c.query(
      `update reports set status = $2, reviewed_at = now() where resource_id = $1 and status in ('new', 'reviewed')`,
      [resourceId, rule.reports],
    );
    await c.query('insert into admin_actions (resource_id, admin_id, action, reason) values ($1, $2, $3, $4)', [
      resourceId, adminId, action, reason,
    ]);

    if (action !== 'delete') return [];
    // Permanent deletion: remove file records (freeing their hashes) and collect objects to purge.
    const files = await c.query('delete from resource_files where resource_id = $1 returning storage_key', [resourceId]);
    const keys: string[] = files.rows.map((r) => r.storage_key);
    if (current.download_pdf_key) keys.push(current.download_pdf_key);
    return keys;
  });
  // Purge storage after the database commit; failures are recorded and retried by the cleanup job.
  await deleteObjects(storageKeys, 'resource_deleted');
}

for (const action of ['hide', 'restore', 'delete'] as const) {
  adminRouter.post(
    `/admin/resources/:resourceId/${action}`,
    handler(async (req, res) => {
      const id = requireResourceId(req.params.resourceId);
      const { reason } = actionSchema.parse(req.body);
      await applyAction(req.admin!.id, id, action, reason);
      res.json({ ok: true });
    }),
  );
}

adminRouter.get(
  '/admin/actions',
  handler(async (req, res) => {
    const { page, pageSize } = pageParams.parse(req.query);
    const total = (await queryOne<{ n: number }>('select count(*)::int as n from admin_actions'))!.n;
    const items = await query(
      `select a.id, a.action, a.reason, a.created_at as "createdAt", ad.email as "adminEmail",
              r.id as "resourceId", r.resource_name as "resourceName", r.status as "resourceStatus"
         from admin_actions a
         join resources r on r.id = a.resource_id
         left join admins ad on ad.id = a.admin_id
        order by a.created_at desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
    );
    res.json({ items, total, page, pageSize });
  }),
);

/** Privacy-conscious product metrics (PRD section 15), computed from aggregate events. */
adminRouter.get(
  '/admin/metrics',
  handler(async (_req, res) => {
    const days = 30;
    const events = await query<{ event: string; n: number }>(
      `select event, count(*)::int as n from analytics_events where created_at > now() - make_interval(days => $1) group by event`,
      [days],
    );
    const count = (name: string) => events.find((e) => e.event === name)?.n ?? 0;
    const fromSearch = (await queryOne<{ opens: number; downloads: number }>(
      `select count(*) filter (where event = 'resource_open')::int as opens,
              count(*) filter (where event = 'download')::int as downloads
         from analytics_events where created_at > now() - make_interval(days => $1) and meta->>'src' = 'search'`,
      [days],
    ))!;
    const byType = await query<{ type: string; n: number }>(
      `select resource_type as type, count(*)::int as n from resources where status in ('published', 'flagged') group by resource_type`,
    );
    const totals = (await queryOne(
      `select count(*) filter (where status in ('published', 'flagged'))::int as "published",
              count(*) filter (where status = 'flagged')::int as "flagged",
              count(*) filter (where status = 'temporarily_hidden')::int as "hidden"
         from resources`,
    ))!;
    const visitors = (await queryOne<{ n: number }>(
      `select count(distinct visitor_key)::int as n from analytics_events
        where visitor_key is not null and created_at >= date_trunc('month', now())`,
    ))!.n;
    const ratio = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 10);
    const uploads = count('upload_success') + count('upload_failed') + count('duplicate_rejected');

    res.json({
      periodDays: days,
      library: { ...totals, byType },
      activity: {
        searches: count('search'),
        resourceOpens: count('resource_open'),
        documentsRead: count('document_view'),
        downloads: count('download'),
        reports: count('report_submitted'),
        monthlyActiveVisitors: visitors,
      },
      uploads: {
        succeeded: count('upload_success'),
        failed: count('upload_failed'),
        duplicatesRejected: count('duplicate_rejected'),
        successRatePercent: ratio(count('upload_success'), uploads),
      },
      conversion: {
        searchToOpenPercent: ratio(fromSearch.opens, count('search')),
        searchToDownloadPercent: ratio(fromSearch.downloads, count('search')),
        previewToDownloadPercent: ratio(count('download'), count('resource_open')),
      },
    });
  }),
);

/* ----------------------------- Administrators ----------------------------- */
// The owner, the original administrator, adds the other administrators and switches their accounts off and on, so the
// database password is needed only once, for the first account (`npm run admin:create`). Every administrator can change
// their own password. Accounts are switched off, never deleted: the action history keeps pointing at who decided. Like
// departments, these changes are not in the action history.

const MIN_PASSWORD = 12;
const passwordRule = (message: string) => z.string().min(MIN_PASSWORD, message).max(200, 'Use 200 characters or fewer.');
const tooShort = `Use at least ${MIN_PASSWORD} characters.`;

const ADMIN_COLUMNS = `id, email, role, is_active as "isActive", created_at as "createdAt"`;

adminRouter.get(
  '/admin/admins',
  requireOwner,
  handler(async (req, res) => {
    const admins = await query<{ id: string }>(`select ${ADMIN_COLUMNS} from admins order by is_active desc, created_at, email`);
    res.set('Cache-Control', 'no-store').json({ admins: admins.map((a) => ({ ...a, isYou: a.id === req.admin!.id })) });
  }),
);

const newAdminSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, 'Use 254 characters or fewer.').email('Enter a valid email address.'),
  password: passwordRule(tooShort),
});

adminRouter.post(
  '/admin/admins',
  requireOwner,
  handler(async (req, res) => {
    const { email, password } = newAdminSchema.parse(req.body);
    const duplicate = () =>
      new AppError(409, 'admin_exists', 'There is already an administrator with this email.', { fields: { email: 'This email already has an account. If it is switched off, switch it on in the list above.' } });
    if (await queryOne('select 1 from admins where email = $1', [email])) throw duplicate();
    try {
      const admin = await queryOne(`insert into admins (email, password_hash) values ($1, $2) returning ${ADMIN_COLUMNS}`, [email, await hashPassword(password)]);
      res.status(201).json({ admin: { ...admin, isYou: false } });
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicate(); // another administrator added the same email a moment ago
      throw err;
    }
  }),
);

adminRouter.patch(
  '/admin/admins/:id',
  requireOwner,
  handler(async (req, res) => {
    const id = requireId(req.params.id, 'admin_not_found', 'We could not find this administrator.');
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    if (id === req.admin!.id) {
      throw new AppError(400, 'cannot_change_yourself', 'You cannot switch off your own account. Ask another administrator.');
    }
    const admin = await tx(async (c) => {
      // Every active account is locked first, so two administrators switching each other off at the same moment cannot
      // leave nobody who can sign in.
      await c.query('select id from admins where is_active order by id for update');
      const target = (await c.query('select id from admins where id = $1 for update', [id])).rows[0];
      if (!target) throw new AppError(404, 'admin_not_found', 'We could not find this administrator.');
      if (!isActive) {
        const others = (await c.query('select count(*)::int as n from admins where is_active and id <> $1', [id])).rows[0].n as number;
        if (others === 0) throw new AppError(409, 'last_administrator', 'At least one administrator must stay switched on.');
      }
      return (await c.query(`update admins set is_active = $2 where id = $1 returning ${ADMIN_COLUMNS}`, [id, isActive])).rows[0];
    });
    res.json({ admin: { ...admin, isYou: false } });
  }),
);

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(200, 'Use 200 characters or fewer.'),
  newPassword: passwordRule(tooShort),
});

adminRouter.post(
  '/admin/password',
  handler(async (req, res) => {
    const { currentPassword, newPassword } = passwordSchema.parse(req.body);
    const me = await queryOne<{ password_hash: string }>('select password_hash from admins where id = $1', [req.admin!.id]);
    if (!me || !(await verifyPassword(currentPassword, me.password_hash))) {
      // 400 and not 401: the website treats 401 as "your session ended" and would send you to the sign-in page.
      throw new AppError(400, 'current_password_wrong', 'The current password is not right.', {
        fields: { currentPassword: 'This is not your current password.' },
      });
    }
    if (newPassword === currentPassword) {
      throw new AppError(400, 'validation_failed', 'Some details need fixing.', { fields: { newPassword: 'Choose a password that is different from the current one.' } });
    }
    // The time is taken here, and the new session is signed after it, so the session in use is never older than the change.
    const changedAt = new Date();
    await query('update admins set password_hash = $2, password_changed_at = $3 where id = $1', [req.admin!.id, await hashPassword(newPassword), changedAt]);
    res.cookie(ADMIN_COOKIE, signAdminToken(req.admin!.id), { ...cookieOptions(), maxAge: config.cookie.sessionHours * 3600 * 1000 });
    res.json({ ok: true });
  }),
);
