import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import type { Request, RequestHandler } from 'express';
import { config } from './config.js';
import { AppError, handler } from './errors.js';
import { queryOne } from './db.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const ADMIN_COOKIE = 'gvu_admin';

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function signAdminToken(adminId: string): string {
  return jwt.sign({ sub: adminId, aud: 'gvu-admin' }, config.jwtSecret, {
    expiresIn: `${config.cookie.sessionHours}h`,
  });
}

export interface AdminIdentity {
  id: string;
  email: string;
  role: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AdminIdentity;
  }
}

/** The original administrator. Only the owner can add other administrators and switch their accounts off or on. */
export const OWNER_ROLE = 'owner';

/** Use after requireAdmin: stops everyone who is not the owner. */
export const requireOwner: RequestHandler = (req, _res, next) => {
  if (req.admin?.role !== OWNER_ROLE) {
    next(new AppError(403, 'owner_only', 'Only the owner can manage administrators.'));
    return;
  }
  next();
};

/** Authenticates and authorises every admin request against the database. */
export const requireAdmin: RequestHandler = handler(async (req: Request, _res, next) => {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (!token) throw new AppError(401, 'unauthenticated', 'Sign in to continue.');
  let adminId: string;
  let openedAt = 0; // seconds since 1970, as a token records it
  try {
    const payload = jwt.verify(token, config.jwtSecret, { audience: 'gvu-admin' }) as jwt.JwtPayload;
    adminId = String(payload.sub);
    openedAt = typeof payload.iat === 'number' ? payload.iat : 0;
  } catch {
    throw new AppError(401, 'unauthenticated', 'Your session has expired. Sign in again.');
  }
  const admin = await queryOne<AdminIdentity & { passwordChangedAt: Date | null }>(
    'select id, email, role, password_changed_at as "passwordChangedAt" from admins where id = $1 and is_active = true',
    [adminId],
  );
  if (!admin) throw new AppError(403, 'forbidden', 'This account cannot use the admin area.');
  // Changing the password ends the sessions opened before it. Compared in whole seconds, as a token records its time.
  if (admin.passwordChangedAt && openedAt < Math.floor(admin.passwordChangedAt.getTime() / 1000)) {
    throw new AppError(401, 'unauthenticated', 'Your password was changed. Sign in again.');
  }
  req.admin = { id: admin.id, email: admin.email, role: admin.role };
  next();
});
