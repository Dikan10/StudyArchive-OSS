import { Router } from 'express';
import { AppError, handler } from '../errors.js';
import { config } from '../config.js';
import { KIND_MIME } from '../files.js';
import { isUuid } from './shared.js';
import { completeUpload, getUploadStatus, initiateSchema, initiateUpload } from '../services/uploads.js';

export const uploadsRouter = Router();

/** Limits the upload form shows to students; the same values are enforced server-side. */
uploadsRouter.get('/uploads/limits', (_req, res) => {
  res.json({
    maxFileBytes: config.limits.maxFileBytes,
    maxImageCount: config.limits.maxImageCount,
    maxTotalBytes: config.limits.maxTotalBytes,
    allowedTypes: Object.values(KIND_MIME),
    allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'docx', 'doc', 'pptx', 'ppt'],
  });
});

uploadsRouter.post(
  '/uploads/initiate',
  handler(async (req, res) => {
    const input = initiateSchema.parse(req.body);
    res.status(201).json(await initiateUpload(input));
  }),
);

const requireUploadId = (raw: unknown) => {
  const id = String(raw);
  if (!isUuid(id)) throw new AppError(404, 'upload_not_found', 'We could not find this upload.');
  return id;
};

uploadsRouter.post(
  '/uploads/:uploadId/complete',
  handler(async (req, res) => {
    res.json(await completeUpload(req, requireUploadId(req.params.uploadId)));
  }),
);

uploadsRouter.get(
  '/uploads/:uploadId/status',
  handler(async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await getUploadStatus(requireUploadId(req.params.uploadId)));
  }),
);
