import 'dotenv/config';

const env = process.env;
export const isProd = env.NODE_ENV === 'production';

function required(name: string, devDefault: string): string {
  const value = env[name];
  if (value) return value;
  if (!isProd) return devDefault;
  throw new Error(`Missing required environment variable ${name}`);
}

function num(name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Environment variable ${name} must be a number`);
  return value;
}

export const config = {
  port: num('PORT', 4000),
  databaseUrl: required('DATABASE_URL', 'postgresql://postgres:password@localhost:5432/postgres'),
  databaseSsl: env.DATABASE_SSL === 'true',
  // Connections each server instance may open. On Vercel, instances are many and short-lived and Supabase's pooler
  // shares the real connections, so a small number is right there (3 to 5); a long-running server can use 10.
  databasePoolMax: num('DATABASE_POOL_MAX', 10),
  // Vercel Cron sends this as "Authorization: Bearer <secret>" to /api/internal/maintenance. Without it the job is off.
  cronSecret: env.CRON_SECRET ?? '',
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: env.TRUST_PROXY === '1',
  jwtSecret: required('JWT_SECRET', 'dev-only-jwt-secret'),
  anonKeySecret: required('ANON_KEY_SECRET', 'dev-only-anon-secret'),
  cookie: {
    sameSite: (env.COOKIE_SAMESITE ?? 'lax') as 'lax' | 'strict' | 'none',
    secure: env.COOKIE_SECURE === 'true' || isProd,
    sessionHours: num('ADMIN_SESSION_HOURS', 8),
  },
  storage: {
    endpoint: env.S3_ENDPOINT ?? '',
    region: env.S3_REGION ?? 'auto',
    bucket: env.S3_BUCKET ?? '',
    accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
  },
  limits: {
    maxFileBytes: num('MAX_FILE_BYTES', 25 * 1024 * 1024),
    maxImageCount: num('MAX_IMAGE_COUNT', 30),
    maxTotalBytes: num('MAX_TOTAL_BYTES', 100 * 1024 * 1024),
  },
  ttl: {
    presignPut: num('PRESIGN_PUT_TTL_SECONDS', 600),
    presignGet: num('PRESIGN_GET_TTL_SECONDS', 300),
    uploadSession: num('UPLOAD_SESSION_TTL_SECONDS', 3600),
  },
  reports: {
    flagThreshold: num('REPORT_FLAG_THRESHOLD', 3),
    hideThreshold: num('REPORT_HIDE_THRESHOLD', 6),
  },
  rateLimit: {
    generalPerMinute: num('RATE_LIMIT_GENERAL_PER_MINUTE', 300),
    uploadsPerHour: num('RATE_LIMIT_UPLOADS_PER_HOUR', 15),
    reportsPerHour: num('RATE_LIMIT_REPORTS_PER_HOUR', 20),
    adminLoginPer15Min: num('RATE_LIMIT_ADMIN_LOGIN_PER_15_MIN', 10),
  },
  clamd: {
    host: env.CLAMD_HOST ?? '',
    port: num('CLAMD_PORT', 3310),
  },
};
