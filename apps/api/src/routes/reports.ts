import { Router } from 'express';
import { AppError, handler } from '../errors.js';
import { anonymousReportKey } from '../anon.js';
import { recordEvent } from '../analytics.js';
import { isUuid } from './shared.js';
import { reportSchema, submitReport } from '../services/reports.js';

export const reportsRouter = Router();

reportsRouter.post(
  '/resources/:resourceId/reports',
  handler(async (req, res) => {
    const id = String(req.params.resourceId);
    if (!isUuid(id)) throw new AppError(404, 'resource_not_found', 'This resource is not available.');
    const input = reportSchema.parse(req.body);
    await submitReport(id, anonymousReportKey(req), input);
    recordEvent(req, 'report_submitted', { resourceId: id });
    // The outcome is deliberately generic: callers never learn the report count or thresholds.
    res.status(201).json({ ok: true });
  }),
);
