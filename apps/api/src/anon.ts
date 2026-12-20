import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import { config } from './config.js';

const hmac = (parts: string[]) =>
  createHmac('sha256', config.anonKeySecret).update(parts.join('|')).digest('hex').slice(0, 40);

/**
 * Privacy-conscious abuse-control identifier for anonymous reports.
 * Uses a short-lived random id sent by the browser (X-Anon-Id) when present, otherwise
 * network signals. Only a keyed hash is stored, never the raw IP address or identifier.
 * It reduces abuse; it does not prove that two reports came from different real students.
 */
export function anonymousReportKey(req: Request): string {
  const anonId = String(req.header('x-anon-id') ?? '').slice(0, 64);
  if (/^[A-Za-z0-9_-]{16,64}$/.test(anonId)) return hmac(['id', anonId]);
  return hmac(['net', req.ip ?? '', String(req.header('user-agent') ?? '').slice(0, 200)]);
}

/** Visitor key for aggregate analytics, rotated monthly so it cannot track people over time. */
export function visitorKey(req: Request): string {
  const month = new Date().toISOString().slice(0, 7);
  return hmac(['visitor', month, req.ip ?? '', String(req.header('user-agent') ?? '').slice(0, 200)]);
}
