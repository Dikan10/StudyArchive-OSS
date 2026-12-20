import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { config } from '../config.js';
import { isUniqueViolation, query, queryOne, tx } from '../db.js';
import { AppError } from '../errors.js';
import {
  KIND_EXT,
  KIND_LABEL,
  KIND_MIME,
  type FileKind,
  hasMacros,
  isImageKind,
  kindFromFileName,
  kindFromMime,
  looksIntact,
  manifestHash,
  mimeAgrees,
  scanBuffer,
  sha256,
  sniffKind,
} from '../files.js';
import { deleteObjects, headObject, presignUpload, readObject } from '../storage.js';
import { mapLimit } from '../concurrency.js';
import { ensureCombinedPdf } from './pdf.js';
import { recordEvent } from '../analytics.js';
import { COURSE_KEY_SQL, courseCodeKey, isPlausibleCourseCode, normalizeCourseCode, normalizeCourseTitle } from '../courseCode.js';

export const RESOURCE_TYPES = ['past_question', 'textbook', 'lecture_note'] as const;

// Files checked in storage at the same time when an upload is completed. Each check is a round trip to storage, so
// one after another is slow for a set of 20 or 30 photos. Reading a file also holds it in memory, hence fewer.
const HEAD_AT_ONCE = 8;
const VERIFY_AT_ONCE = 4;

/** Academic year such as 2023/2024; the second year must follow the first. */
export function isValidAcademicYear(value: string): boolean {
  const m = /^(\d{4})\/(\d{4})$/.exec(value);
  return !!m && Number(m[2]) === Number(m[1]) + 1;
}

const fileDescriptor = z.object({
  name: z.string().trim().min(1, 'Choose a file.').max(255, 'File name is too long.'),
  mimeType: z.string().max(100),
  size: z.number().int().positive('This file is empty.'),
});

export const initiateSchema = z
  .object({
    contributorName: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(100, 'Use 100 characters or fewer.'),
    resourceType: z.enum(RESOURCE_TYPES, { errorMap: () => ({ message: 'Choose a resource type.' }) }),
    resourceName: z.string().trim().min(3, 'Enter a resource name (at least 3 characters).').max(200, 'Use 200 characters or fewer.'),
    collegeId: z.string().uuid('Choose a college.'),
    departmentId: z.string().uuid('Choose a department.'),
    levelId: z.number().int('Choose a level.'),
    // Without a courseId the course is not in the library yet: the first resource uploaded for it creates it.
    courseId: z.string().uuid('Choose a course.').nullish(),
    courseCode: z.string().trim().min(1, 'Enter the course code, for example CSC 101.').max(40, 'Use 40 characters or fewer.'),
    courseTitle: z.string().trim().min(3, 'Enter the course title (at least 3 characters).').max(200, 'Use 200 characters or fewer.'),
    academicYear: z.string().trim().nullish(),
    files: z.array(fileDescriptor).min(1, 'Choose at least one file.'),
  })
  .superRefine((value, ctx) => {
    if (!value.courseId && !isPlausibleCourseCode(value.courseCode)) {
      ctx.addIssue({ code: 'custom', path: ['courseCode'], message: 'Enter the course code, for example CSC 101.' });
    }
    if (value.resourceType === 'past_question') {
      if (!value.academicYear) {
        ctx.addIssue({ code: 'custom', path: ['academicYear'], message: 'Choose the academic year for this past question.' });
      } else if (!isValidAcademicYear(value.academicYear)) {
        ctx.addIssue({ code: 'custom', path: ['academicYear'], message: 'Use the format 2023/2024.' });
      }
    }
  });

export type InitiateInput = z.infer<typeof initiateSchema>;

export interface PlannedFile {
  name: string;
  size: number;
  kind: FileKind;
}

/** Validates the file set independently of the browser: types, counts and sizes. */
export function planFiles(files: InitiateInput['files']): PlannedFile[] {
  const { maxFileBytes, maxImageCount, maxTotalBytes } = config.limits;
  const planned: PlannedFile[] = files.map((f, i) => {
    const kind = kindFromFileName(f.name);
    if (!kind || !mimeAgrees(kind, f.mimeType)) {
      throw new AppError(400, 'unsupported_file', `"${f.name}" is not a supported file. Use a PDF, Word, PowerPoint, JPG or PNG file.`, {
        fields: { [`files.${i}`]: 'Use a PDF, Word, PowerPoint, JPG or PNG file.' },
      });
    }
    if (f.size > maxFileBytes) {
      throw new AppError(400, 'file_too_large', `"${f.name}" is larger than ${formatMb(maxFileBytes)}.`, {
        fields: { [`files.${i}`]: `Files can be up to ${formatMb(maxFileBytes)}.` },
      });
    }
    return { name: f.name, size: f.size, kind };
  });

  // A PDF, a Word document or a PowerPoint presentation is a resource on its own. Only images can be pages of one resource.
  const documents = planned.filter((f) => !isImageKind(f.kind)).length;
  if (documents > 0 && planned.length > 1) {
    throw new AppError(400, 'mixed_files', 'Upload one document (a PDF, Word or PowerPoint file) or one or more images. They cannot be mixed.', {
      fields: { files: 'Choose one document, or several images.' },
    });
  }
  if (planned.length > maxImageCount) {
    throw new AppError(400, 'too_many_files', `You can upload up to ${maxImageCount} images in one resource.`, {
      fields: { files: `Choose ${maxImageCount} images or fewer.` },
    });
  }
  const total = planned.reduce((sum, f) => sum + f.size, 0);
  if (total > maxTotalBytes) {
    throw new AppError(400, 'total_too_large', `The files together are larger than ${formatMb(maxTotalBytes)}.`, {
      fields: { files: `Keep the total under ${formatMb(maxTotalBytes)}.` },
    });
  }
  return planned;
}

const formatMb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

interface ResolvedCourse {
  /** Set when the course is already in the library. */
  courseId: string | null;
  /** Set when this is the first resource for the course: the course is created when the resource is published. */
  newCourse: { departmentId: string; code: string; title: string } | null;
}

const failContext = (field: string, message: string): never => {
  throw new AppError(400, 'invalid_academic_context', message, { fields: { [field]: message } });
};

/** A course that is not in the library yet. The department, college and level are checked; the course is made on publish. */
async function resolveNewCourse(input: InitiateInput): Promise<ResolvedCourse> {
  const department = await queryOne<{ college_id: string }>('select college_id from departments where id = $1', [input.departmentId]);
  if (!department) return failContext('departmentId', 'We could not find this department. Choose another one.');
  if (department.college_id !== input.collegeId) return failContext('collegeId', 'This department does not belong to the selected college.');
  if (!(await queryOne('select 1 from levels where id = $1', [input.levelId]))) return failContext('levelId', 'Choose a level.');

  // The same code in another spelling (CSC101, csc 101) is the same course: use it instead of adding a copy.
  const known = await queryOne<{ id: string; is_active: boolean }>(
    `select id, is_active from courses where department_id = $1 and ${COURSE_KEY_SQL} = $2`,
    [input.departmentId, courseCodeKey(input.courseCode)],
  );
  if (known && !known.is_active) return failContext('courseCode', 'This course is not available. Check the course code.');
  if (known) return { courseId: known.id, newCourse: null };
  return {
    courseId: null,
    newCourse: {
      departmentId: input.departmentId,
      code: normalizeCourseCode(input.courseCode),
      title: normalizeCourseTitle(input.courseTitle),
    },
  };
}

/** The course, department, college and level must agree with the academic hierarchy. */
async function validateAcademicContext(input: InitiateInput): Promise<ResolvedCourse> {
  if (!input.courseId) return resolveNewCourse(input);
  const row = await queryOne<{
    course_code: string;
    course_title: string;
    is_active: boolean;
    department_id: string;
    college_id: string;
    level_ok: boolean;
  }>(
    `select c.course_code, c.course_title, c.is_active, c.department_id, d.college_id,
            exists (select 1 from course_levels cl where cl.course_id = c.id and cl.level_id = $2) as level_ok
       from courses c join departments d on d.id = c.department_id
      where c.id = $1`,
    [input.courseId, input.levelId],
  );
  const fail = (field: string, message: string) => {
    throw new AppError(400, 'invalid_academic_context', message, { fields: { [field]: message } });
  };
  if (!row || !row.is_active) fail('courseId', 'This course is not available. Choose another course.');
  if (row!.department_id !== input.departmentId) fail('departmentId', 'This course does not belong to the selected department.');
  if (row!.college_id !== input.collegeId) fail('collegeId', 'This department does not belong to the selected college.');
  if (!row!.level_ok) fail('levelId', 'This course is not offered at the selected level.');
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  if (norm(row!.course_code) !== norm(input.courseCode) || norm(row!.course_title) !== norm(input.courseTitle)) {
    fail('courseId', 'The course code and title do not match the course record.');
  }
  return { courseId: input.courseId, newCourse: null };
}

export async function initiateUpload(input: InitiateInput) {
  const planned = planFiles(input.files);
  const course = await validateAcademicContext(input);

  const uploadId = randomUUID();
  const expiresAt = new Date(Date.now() + config.ttl.uploadSession * 1000);
  const isPast = input.resourceType === 'past_question';
  const metadata = {
    contributorName: input.contributorName,
    resourceType: input.resourceType,
    resourceName: input.resourceName,
    academicYear: isPast ? input.academicYear : null,
    ...(course.newCourse ? { newCourse: course.newCourse } : {}),
  };

  // Object keys are generated here; the original filename is never used as a path.
  const items = planned.map((f, i) => ({
    ...f,
    pageOrder: i + 1,
    storageKey: `resources/${uploadId}/${randomUUID()}.${KIND_EXT[f.kind]}`,
  }));

  await tx(async (c) => {
    await c.query(
      `insert into upload_sessions (id, course_id, level_id, metadata, expires_at) values ($1, $2, $3, $4, $5)`,
      [uploadId, course.courseId, input.levelId, JSON.stringify(metadata), expiresAt],
    );
    for (const item of items) {
      await c.query(
        `insert into upload_files (upload_id, storage_key, original_file_name, declared_mime, declared_size, page_order)
         values ($1, $2, $3, $4, $5, $6)`,
        [uploadId, item.storageKey, item.name, KIND_MIME[item.kind], item.size, item.pageOrder],
      );
    }
  });

  const files = await Promise.all(
    items.map(async (item) => ({
      pageOrder: item.pageOrder,
      name: item.name,
      mimeType: KIND_MIME[item.kind],
      size: item.size,
      uploadUrl: await presignUpload(item.storageKey, KIND_MIME[item.kind], item.size),
    })),
  );

  return { uploadId, expiresAt: expiresAt.toISOString(), files };
}

interface SessionRow {
  id: string;
  status: 'pending' | 'finalizing' | 'completed' | 'failed' | 'expired';
  course_id: string | null;
  level_id: number;
  metadata: {
    contributorName: string;
    resourceType: string;
    resourceName: string;
    academicYear: string | null;
    newCourse?: { departmentId: string; code: string; title: string };
  };
  resource_id: string | null;
  failure_code: string | null;
  expires_at: Date;
}

interface UploadFileRow {
  storage_key: string;
  original_file_name: string;
  declared_mime: string;
  declared_size: number;
  page_order: number;
}

export async function getUploadStatus(uploadId: string) {
  const s = await queryOne<SessionRow>('select * from upload_sessions where id = $1', [uploadId]);
  if (!s) throw new AppError(404, 'upload_not_found', 'We could not find this upload.');
  return {
    uploadId: s.id,
    status: s.status,
    resourceId: s.resource_id,
    failureCode: s.failure_code,
    expiresAt: s.expires_at.toISOString(),
  };
}

async function failUpload(
  req: Request,
  session: SessionRow,
  keys: string[],
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): Promise<never> {
  await query(`update upload_sessions set status = 'failed', failure_code = $2 where id = $1`, [session.id, code]);
  await deleteObjects(keys, `upload_failed:${code}`);
  recordEvent(req, code.startsWith('duplicate') ? 'duplicate_rejected' : 'upload_failed', { meta: { code } });
  throw new AppError(status, code, message, details);
}

/**
 * Verifies every stored object, hashes it, checks for duplicates and only then
 * publishes the resource. Nothing is published unless every step passes.
 */
export async function completeUpload(req: Request, uploadId: string) {
  const existing = await queryOne<SessionRow>('select * from upload_sessions where id = $1', [uploadId]);
  if (!existing) throw new AppError(404, 'upload_not_found', 'We could not find this upload.');
  if (existing.status === 'completed') return { resourceId: existing.resource_id!, status: 'published' as const };
  if (existing.status === 'failed' || existing.status === 'expired') {
    throw new AppError(410, existing.failure_code ?? 'upload_expired', 'This upload can no longer be completed. Start a new upload.');
  }
  if (existing.expires_at.getTime() < Date.now()) {
    throw new AppError(410, 'upload_expired', 'This upload took too long and expired. Start a new upload.');
  }

  // Claim the session so two requests cannot finalize it at once.
  const session = await queryOne<SessionRow>(
    `update upload_sessions set status = 'finalizing' where id = $1 and status = 'pending' returning *`,
    [uploadId],
  );
  if (!session) throw new AppError(409, 'upload_in_progress', 'This upload is already being checked. Wait a moment.');

  const files = await query<UploadFileRow>('select * from upload_files where upload_id = $1 order by page_order', [uploadId]);
  const keys = files.map((f) => f.storage_key);

  try {
    // 1. Every expected object must exist with the expected size.
    const heads = await mapLimit(files, HEAD_AT_ONCE, (f) => headObject(f.storage_key));
    const missing = files.filter((f, i) => !heads[i] || heads[i]!.size !== Number(f.declared_size)).map((f) => f.page_order);
    if (missing.length > 0) {
      await query(`update upload_sessions set status = 'pending' where id = $1`, [uploadId]);
      throw new AppError(422, 'upload_incomplete', 'Some files did not finish uploading. Try again.', { missingPages: missing });
    }

    // 2. Verify actual content, hash and scan each file. A few files are read at a time; when several have a problem,
    // the first one in page order is the one reported, as when they were checked one by one.
    type Checked =
      | { ok: true; f: UploadFileRow; hash: string; mime: string }
      | { ok: false; status: number; code: string; message: string; details?: Record<string, unknown> };
    const checked = await mapLimit(files, VERIFY_AT_ONCE, async (f): Promise<Checked> => {
      const buf = await readObject(f.storage_key, config.limits.maxFileBytes);
      const declaredKind = kindFromMime(f.declared_mime)!;
      const actualKind = sniffKind(buf);
      if (actualKind !== declaredKind || !looksIntact(declaredKind, buf)) {
        return {
          ok: false,
          status: 422,
          code: 'invalid_file',
          message: `"${f.original_file_name}" is damaged or is not a real ${KIND_LABEL[declaredKind]}.`,
          details: { fields: { [`files.${f.page_order - 1}`]: 'This file is damaged or is not the type it claims to be.' } },
        };
      }
      if (hasMacros(declaredKind, buf)) {
        return {
          ok: false,
          status: 422,
          code: 'macros_not_allowed',
          message: `"${f.original_file_name}" contains macros, which are not allowed. Save a copy without macros and upload that.`,
          details: { fields: { [`files.${f.page_order - 1}`]: 'This file contains macros. Save a copy without them.' } },
        };
      }
      try {
        if ((await scanBuffer(buf)) === 'infected') {
          return { ok: false, status: 422, code: 'malware_detected', message: `"${f.original_file_name}" was rejected by the security scan.` };
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        console.error('Malware scan failed:', (err as Error).message);
        return { ok: false, status: 503, code: 'scan_unavailable', message: 'We could not scan your files for safety. Try again later.' };
      }
      return { ok: true, f, hash: sha256(buf), mime: KIND_MIME[declaredKind] };
    });
    const problem = checked.find((c) => !c.ok);
    if (problem && !problem.ok) {
      return await failUpload(req, session, keys, problem.status, problem.code, problem.message, problem.details);
    }
    const verified = checked.flatMap((c) => (c.ok ? [c] : []));
    const hashes = verified.map((v) => v.hash);

    // 3. Duplicate checks, then publish in one transaction.
    const manifest = manifestHash(hashes);
    try {
      const resourceId = await tx(async (c) => {
        // The ordered set is checked first so an identical set gets the clearer message.
        const dupSet = await c.query(
          `select id, resource_name, status from resources where manifest_hash = $1 and status <> 'deleted' limit 1`,
          [manifest],
        );
        if (dupSet.rows[0]) throw new DuplicateError('resource', dupSet.rows[0], hashes);
        const dupFile = await c.query(
          `select r.id, r.resource_name, r.status, f.file_hash
             from resource_files f join resources r on r.id = f.resource_id
            where f.file_hash = any($1::text[]) limit 1`,
          [hashes],
        );
        if (dupFile.rows[0]) throw new DuplicateError('file', dupFile.rows[0], hashes);

        const m = session.metadata;
        // Only now, with every check passed, is a new course made: a failed upload never leaves one behind.
        const courseId = await resolveCourse(c, session);
        await c.query('insert into course_levels (course_id, level_id) values ($1, $2) on conflict do nothing', [courseId, session.level_id]);
        const inserted = await c.query(
          `insert into resources (course_id, level_id, resource_type, resource_name, contributor_name, academic_year, manifest_hash, status)
           values ($1, $2, $3, $4, $5, $6, $7, 'published') returning id`,
          [courseId, session.level_id, m.resourceType, m.resourceName, m.contributorName, m.academicYear, manifest],
        );
        const id = inserted.rows[0].id as string;
        for (const v of verified) {
          await c.query(
            `insert into resource_files (resource_id, storage_key, original_file_name, mime_type, file_size, file_hash, page_order)
             values ($1, $2, $3, $4, $5, $6, $7)`,
            [id, v.f.storage_key, v.f.original_file_name, v.mime, v.f.declared_size, v.hash, v.f.page_order],
          );
        }
        await c.query(
          `update upload_sessions set status = 'completed', resource_id = $2, completed_at = now() where id = $1`,
          [uploadId, id],
        );
        return id;
      });
      recordEvent(req, 'upload_success', { resourceId });
      // A document of several images is downloaded as one PDF. Build it now, while the person who uploaded is waiting
      // anyway, so the first student to press Download does not wait for it. If this fails, the first download builds it.
      if (verified.length > 1) {
        await ensureCombinedPdf(resourceId, null).catch((err) => console.error('Combined PDF not prepared:', (err as Error).message));
      }
      return { resourceId, status: 'published' as const };
    } catch (err) {
      if (err instanceof DuplicateError) return await duplicateFailure(req, session, keys, err.kind, err.existing);
      if (err instanceof CourseUnavailableError) {
        const message = 'This course is no longer available. Choose another course.';
        return await failUpload(req, session, keys, 400, 'invalid_academic_context', message, {
          fields: { [session.course_id ? 'courseId' : 'courseCode']: message },
        });
      }
      if (isUniqueViolation(err)) {
        // A concurrent upload of the same content won the race.
        const kind = err.constraint?.includes('manifest') ? 'resource' : 'file';
        return await duplicateFailure(req, session, keys, kind, null);
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    // Unexpected failure after files were uploaded: never leave a half-published resource.
    console.error('Upload finalization failed:', err);
    await query(`update upload_sessions set status = 'failed', failure_code = 'finalize_failed' where id = $1`, [uploadId]).catch(() => undefined);
    await deleteObjects(keys, 'finalize_failed');
    recordEvent(req, 'upload_failed', { meta: { code: 'finalize_failed' } });
    throw new AppError(500, 'finalize_failed', 'We could not finish publishing your resource. Nothing was published. Try again.');
  }
}

class CourseUnavailableError extends Error {
  constructor() {
    super('course unavailable');
  }
}

/**
 * The course this resource belongs to. For a course that is not in the library yet it is created here, inside the
 * publishing transaction. If another upload made it first, that course is used, so there is never a copy.
 */
async function resolveCourse(c: PoolClient, session: SessionRow): Promise<string> {
  if (session.course_id) {
    const row = (await c.query('select is_active from courses where id = $1', [session.course_id])).rows[0];
    if (!row?.is_active) throw new CourseUnavailableError();
    return session.course_id;
  }
  const nc = session.metadata.newCourse!;
  const find = async () =>
    (await c.query(`select id, is_active from courses where department_id = $1 and ${COURSE_KEY_SQL} = $2`, [nc.departmentId, courseCodeKey(nc.code)])).rows[0] as
      | { id: string; is_active: boolean }
      | undefined;
  let course = await find();
  if (!course) {
    const created = await c.query(
      `insert into courses (department_id, course_code, course_title) values ($1, $2, $3) on conflict do nothing returning id`,
      [nc.departmentId, nc.code, nc.title],
    );
    course = created.rows[0] ? { id: created.rows[0].id as string, is_active: true } : await find();
  }
  if (!course?.is_active) throw new CourseUnavailableError();
  return course.id;
}

class DuplicateError extends Error {
  constructor(
    public kind: 'file' | 'resource',
    public existing: { id: string; resource_name: string; status: string } | null,
    _hashes: string[],
  ) {
    super('duplicate');
  }
}

async function duplicateFailure(
  req: Request,
  session: SessionRow,
  keys: string[],
  kind: 'file' | 'resource',
  existing: { id: string; resource_name: string; status: string } | null,
): Promise<never> {
  // Only point to an existing resource that students can actually open.
  const visible = existing && (existing.status === 'published' || existing.status === 'flagged') ? existing : null;
  const message =
    kind === 'resource'
      ? 'This exact set of files is already in the library.'
      : 'One of these files is already in the library.';
  return failUpload(req, session, keys, 409, kind === 'resource' ? 'duplicate_resource' : 'duplicate_file', message, {
    existing: visible ? { id: visible.id, name: visible.resource_name } : null,
  });
}

export async function expireStaleUploads(): Promise<number> {
  const stale = await query<{ id: string }>(
    `update upload_sessions set status = 'expired', failure_code = 'upload_expired'
      where status in ('pending', 'finalizing') and expires_at < now() returning id`,
  );
  if (stale.length === 0) return 0;
  const keys = await query<{ storage_key: string }>(
    'select storage_key from upload_files where upload_id = any($1::uuid[])',
    [stale.map((s) => s.id)],
  );
  await deleteObjects(keys.map((k) => k.storage_key), 'upload_expired');
  return stale.length;
}
