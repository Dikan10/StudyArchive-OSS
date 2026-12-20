import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db.js';
import { AppError, handler } from '../errors.js';
import { presignRead } from '../storage.js';
import { ensureCombinedPdf } from '../services/pdf.js';
import { recordEvent } from '../analytics.js';
import {
  PUBLIC_STATUSES,
  RESOURCE_SUMMARY_FROM,
  RESOURCE_SUMMARY_SELECT,
  RESOURCE_TYPE_VALUES,
  isUuid,
  pageParams,
} from './shared.js';

export const resourcesRouter = Router();

const listQuery = pageParams.extend({
  courseId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  levelId: z.coerce.number().int().optional(),
  type: z.enum(RESOURCE_TYPE_VALUES).optional(),
  academicYear: z.string().regex(/^\d{4}\/\d{4}$/).optional(),
});

resourcesRouter.get(
  '/resources',
  handler(async (req, res) => {
    const f = listQuery.parse(req.query);
    const params: unknown[] = [PUBLIC_STATUSES];
    const where = ['r.status = any($1::resource_status[])'];
    const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
    if (f.courseId) add('r.course_id = ?', f.courseId);
    if (f.departmentId) add('c.department_id = ?', f.departmentId);
    if (f.levelId) add('r.level_id = ?', f.levelId);
    if (f.type) add('r.resource_type = ?', f.type);
    if (f.academicYear) add('r.academic_year = ?', f.academicYear);

    const whereSql = where.join(' and ');
    const total = (await queryOne<{ n: number }>(`select count(*)::int as n ${RESOURCE_SUMMARY_FROM} where ${whereSql}`, params))!.n;
    const items = await query(
      `select ${RESOURCE_SUMMARY_SELECT} ${RESOURCE_SUMMARY_FROM}
        where ${whereSql}
        order by r.academic_year desc nulls last, r.created_at desc
        limit ${f.pageSize} offset ${(f.page - 1) * f.pageSize}`,
      params,
    );
    res.json({ items, total, page: f.page, pageSize: f.pageSize });
  }),
);

/** Loads a resource students may see; hidden and deleted resources look like they do not exist. */
async function loadPublicResource(id: string) {
  if (!isUuid(id)) throw new AppError(404, 'resource_not_found', 'This resource is not available.');
  const resource = await queryOne(
    `select ${RESOURCE_SUMMARY_SELECT}, r.download_pdf_key as "downloadPdfKey" ${RESOURCE_SUMMARY_FROM}
      where r.id = $1 and r.status = any($2::resource_status[])`,
    [id, PUBLIC_STATUSES],
  );
  if (!resource) throw new AppError(404, 'resource_not_found', 'This resource is not available.');
  return resource;
}

const filesFor = (resourceId: string) =>
  query<{ id: string; storage_key: string; original_file_name: string; mime_type: string; file_size: number; page_order: number }>(
    'select id, storage_key, original_file_name, mime_type, file_size, page_order from resource_files where resource_id = $1 order by page_order',
    [resourceId],
  );

resourcesRouter.get(
  '/resources/:resourceId',
  handler(async (req, res) => {
    const { downloadPdfKey: _omit, ...resource } = await loadPublicResource(String(req.params.resourceId));
    const files = await filesFor(resource.id);
    const src = req.query.src === 'search' ? 'search' : 'direct';
    // The reader page loads the same resource right after the resource page did. That is a student reading the
    // document on the site, so it is counted as a view and not as a second open.
    const reader = req.query.src === 'reader';
    recordEvent(req, reader ? 'document_view' : 'resource_open', { resourceId: resource.id, meta: { src: reader ? 'reader' : src } });
    res.set('Cache-Control', 'no-store').json({
      resource: {
        ...resource,
        warning: resource.status === 'flagged'
          ? 'Students have reported a problem with this resource. Check it carefully before relying on it.'
          : null,
        files: files.map((f) => ({
          id: f.id,
          pageOrder: f.page_order,
          fileName: f.original_file_name,
          mimeType: f.mime_type,
          size: f.file_size,
          // Stable path; the API signs a fresh short-lived storage URL on each request.
          viewPath: `/api/resources/${resource.id}/files/${f.id}/view`,
          // The same URL as JSON, for viewers that read the file with fetch() (see the route below).
          viewLinkPath: `/api/resources/${resource.id}/files/${f.id}/view-link`,
        })),
      },
    });
  }),
);

/** Signs a short-lived inline (preview) URL for one file of a public resource. 404 if either is not available. */
async function signedPreviewUrl(resourceId: string, fileId: string): Promise<string> {
  const resource = await loadPublicResource(resourceId);
  const file = isUuid(fileId)
    ? await queryOne<{ storage_key: string; original_file_name: string; mime_type: string }>(
        'select storage_key, original_file_name, mime_type from resource_files where id = $1 and resource_id = $2',
        [fileId, resource.id],
      )
    : null;
  if (!file) throw new AppError(404, 'file_not_found', 'This file is not available.');
  return presignRead(file.storage_key, { disposition: 'inline', fileName: file.original_file_name, mimeType: file.mime_type });
}

resourcesRouter.get(
  '/resources/:resourceId/files/:fileId/view',
  handler(async (req, res) => {
    const url = await signedPreviewUrl(String(req.params.resourceId), String(req.params.fileId));
    // The website embeds this URL in <img> and <iframe>, from a different origin than the API. Helmet's default
    // `same-origin` policy would make the browser refuse it (net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin).
    // Only this route is loosened: it serves published, public documents and nothing else.
    res.set({ 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'cross-origin' }).redirect(302, url);
  }),
);

/**
 * The same preview URL as JSON, for the phone PDF viewer. It reads the file with fetch(), and following the redirect
 * above from JavaScript would send `Origin: null` to storage and fail the storage bucket's CORS check. Asking for the
 * URL first lets the browser fetch the bytes straight from storage with the website's own origin.
 */
resourcesRouter.get(
  '/resources/:resourceId/files/:fileId/view-link',
  handler(async (req, res) => {
    const url = await signedPreviewUrl(String(req.params.resourceId), String(req.params.fileId));
    res.set('Cache-Control', 'no-store').json({ url });
  }),
);

const downloadQuery = z.object({
  fileId: z.string().uuid().optional(),
  src: z.enum(['search', 'direct']).optional(),
});

/**
 * Returns a short-lived authorised download URL. A single file downloads as-is; a
 * multi-image resource downloads as one generated PDF unless one image is requested.
 */
resourcesRouter.get(
  '/resources/:resourceId/download-link',
  handler(async (req, res) => {
    const { fileId, src } = downloadQuery.parse(req.query);
    const resource = await loadPublicResource(String(req.params.resourceId));
    const files = await filesFor(resource.id);
    if (files.length === 0) throw new AppError(404, 'file_not_found', 'This file is not available.');

    const baseName = resource.name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'resource';
    let url: string;
    let fileName: string;

    if (fileId) {
      const file = files.find((f) => f.id === fileId);
      if (!file) throw new AppError(404, 'file_not_found', 'This file is not available.');
      fileName = file.original_file_name;
      url = await presignRead(file.storage_key, { disposition: 'attachment', fileName, mimeType: file.mime_type });
    } else if (files.length === 1) {
      const file = files[0]!;
      fileName = file.original_file_name;
      url = await presignRead(file.storage_key, { disposition: 'attachment', fileName, mimeType: file.mime_type });
    } else {
      const key = await ensureCombinedPdf(resource.id, resource.downloadPdfKey);
      fileName = `${baseName}.pdf`;
      url = await presignRead(key, { disposition: 'attachment', fileName, mimeType: 'application/pdf' });
    }

    recordEvent(req, 'download', { resourceId: resource.id, meta: { src: src ?? 'direct' } });
    res.set('Cache-Control', 'no-store').json({ url, fileName });
  }),
);
