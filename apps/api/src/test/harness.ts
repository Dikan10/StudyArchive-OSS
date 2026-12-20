import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { createServer as createProbeServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..', '..');

/** Extra flags for the throwaway Postgres server. */
const POSTGRES_FLAGS: string[] = [];

export interface Ctx {
  collegeId: string;
  departmentId: string;
  otherCollegeId: string;
  courseId: string;
  course201Id: string;
  level100: number;
  level200: number;
}

/** Asks the OS for an unused port, so repeated or parallel runs never collide. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createProbeServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

const execFileAsync = promisify(execFile);

/**
 * On Windows the library force-kills Postgres with `taskkill /f /t`. Postgres can start a replacement helper
 * process while that tree is being killed, and the helper is then left running with the data folder open.
 * Every Postgres helper is a direct child of the main process, so stop whatever is still parented to it.
 * The path filter guarantees we only ever touch the embedded Postgres binary.
 */
async function stopStrayChildren(mainPid: number | undefined): Promise<void> {
  if (process.platform !== 'win32' || !Number.isInteger(mainPid)) return;
  const script =
    `Get-CimInstance Win32_Process -Filter "ParentProcessId=${mainPid} AND Name='postgres.exe'" | ` +
    `Where-Object { $_.ExecutablePath -like '*embedded-postgres*' } | ` +
    `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      timeout: 15_000,
      windowsHide: true,
    });
  } catch (err) {
    console.warn('Could not check for stray PostgreSQL processes:', (err as Error).message);
  }
}

const withTimeout = <T>(work: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} did not finish within ${ms / 1000}s`)), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });

/**
 * Starts a throwaway PostgreSQL and returns its URL plus a teardown that is safe to call at any stage.
 *
 * On Windows the library stops Postgres with `taskkill /f /t`, then deletes the data folder with one
 * non-retrying `fs.rm`. A briefly locked file makes that throw, which fails the test run even though every
 * test passed. So we delete the folder ourselves, with retries, and never let a cleanup problem fail a run.
 */
async function startPostgres() {
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), 'gvu-test-pg-'));
  const recentLog: string[] = [];
  const keepLog = (message: unknown) => {
    recentLog.push(String(message));
    if (recentLog.length > 60) recentLog.shift();
  };

  const server = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true, // the library would delete the folder itself, without retries; we do it below
    postgresFlags: POSTGRES_FLAGS,
    onLog: keepLog,
    onError: keepLog,
  });

  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= (async () => {
      // Read the main process id first: the library forgets it once stopped. (Its field is private.)
      const mainPid = (server as unknown as { process?: { pid?: number } }).process?.pid;
      try {
        // The library waits for an 'exit' event, which never comes if Postgres already exited.
        await withTimeout(server.stop(), 20_000, 'Stopping PostgreSQL');
      } catch (err) {
        console.warn('Embedded PostgreSQL did not stop cleanly:', (err as Error).message);
      }
      await stopStrayChildren(mainPid);
      try {
        await rm(dataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      } catch (err) {
        console.warn(`Could not delete the temporary database folder ${dataDir}:`, (err as Error).message);
      }
    })());

  try {
    await server.initialise();
    await withTimeout(server.start(), 60_000, 'Starting PostgreSQL');
  } catch (err) {
    await stop();
    // The library rejects with no reason when Postgres exits early, so include its own log.
    const reason = err instanceof Error ? err.message : 'it exited during startup';
    throw new Error(`Embedded PostgreSQL failed to start: ${reason}\n${recentLog.slice(-15).join('')}`);
  }

  return { url: `postgresql://postgres:postgres@localhost:${port}/postgres`, stop };
}

/**
 * Starts a throwaway PostgreSQL, applies the real migration, and boots the real Express app.
 * The app listens on a random free port unless `port` is given.
 */
export async function startHarness(options: { port?: number } = {}) {
  const postgres = await startPostgres();
  let httpServer: Server | undefined;
  let dbModule: typeof import('../db.js') | undefined;

  // Safe to call whether startup finished or failed part-way.
  const stop = async () => {
    try {
      httpServer?.closeAllConnections(); // drop keep-alive sockets so close() can finish
      httpServer?.close();
    } catch { /* already closed */ }
    try {
      await dbModule?.pool.end();
    } catch (err) {
      console.warn('Database pool did not close cleanly:', (err as Error).message);
    }
    await postgres.stop();
  };

  try {
    const setup = new pg.Client({ connectionString: postgres.url });
    await setup.connect();
    try {
      // Every migration, in order, exactly as a real database would receive them.
      const migrations = join(root, 'supabase', 'migrations');
      for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
        await setup.query(readFileSync(join(migrations, file), 'utf8'));
      }
      await setup.query(readFileSync(join(root, 'supabase', 'seed.sample.sql'), 'utf8'));
    } finally {
      await setup.end();
    }

    // Configuration is read at import time, so set the environment first.
    Object.assign(process.env, {
      NODE_ENV: 'test',
      DATABASE_URL: postgres.url,
      STORAGE_DRIVER: 'memory',
      JWT_SECRET: 'test-jwt-secret',
      CRON_SECRET: 'test-cron-secret',
      ANON_KEY_SECRET: 'test-anon-secret',
      RATE_LIMIT_GENERAL_PER_MINUTE: '100000',
      RATE_LIMIT_UPLOADS_PER_HOUR: '100000',
      RATE_LIMIT_REPORTS_PER_HOUR: '100000',
      RATE_LIMIT_ADMIN_LOGIN_PER_15_MIN: '100000',
      MAX_FILE_BYTES: String(5 * 1024 * 1024),
      MAX_IMAGE_COUNT: '5',
    });
    const { createApp } = await import('../app.js');
    const db = await import('../db.js');
    dbModule = db;
    const storage = await import('../storage.js');
    const auth = await import('../auth.js');
    const uploads = await import('../services/uploads.js');

    const server = createApp().listen(options.port ?? 0);
    httpServer = server;
    const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;

    const one = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params))[0]!;
    const ctx: Ctx = {
      collegeId: (await one('select id from colleges where slug = $1', ['sample-science'])).id,
      otherCollegeId: (await one('select id from colleges where slug = $1', ['sample-humanities'])).id,
      departmentId: (await one('select id from departments where slug = $1', ['sample-computer-science'])).id,
      courseId: (await one('select id from courses where course_code = $1', ['CSC 101'])).id,
      course201Id: (await one('select id from courses where course_code = $1', ['CSC 201'])).id,
      level100: (await one('select id from levels where name = $1', ['100 Level'])).id,
      level200: (await one('select id from levels where name = $1', ['200 Level'])).id,
    };

    async function call(method: 'GET' | 'POST' | 'PATCH', path: string, opts: { body?: unknown; headers?: Record<string, string>; cookie?: string } = {}) {
      const res = await fetch(`${base}${path}`, {
        method,
        redirect: 'manual',
        headers: {
          ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(opts.cookie ? { Cookie: opts.cookie } : {}),
          ...opts.headers,
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      let json: any = null;
      try { json = await res.json(); } catch { /* not JSON */ }
      return { status: res.status, json, headers: res.headers };
    }

    return {
      ctx,
      base,
      call,
      db,
      storage,
      uploads,
      one,
      async createAdmin(email: string, password: string, role = 'admin') {
        await db.query('insert into admins (email, password_hash, role) values ($1, $2, $3)', [email, await auth.hashPassword(password), role]);
      },
      async loginCookie(email: string, password: string) {
        const res = await call('POST', '/admin/login', { body: { email, password } });
        const cookie = res.headers.getSetCookie().find((c) => c.startsWith('gvu_admin='));
        return { status: res.status, cookie: cookie?.split(';')[0] };
      },
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}

/* ------------------------------ Fixture files ------------------------------ */

export interface Fixture { name: string; mime: string; bytes: Buffer }

/** A tiny file that passes content checks. The seed makes its hash unique. */
export const pdf = (seed: string, name = `${seed}.pdf`): Fixture => ({
  name,
  mime: 'application/pdf',
  bytes: Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n% ${seed}\ntrailer<<>>\n%%EOF\n`),
});

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** A real, decodable PNG whose bytes differ for every seed. */
export const png = (seed: number, name = `page-${seed}.png`): Fixture => {
  const w = 4, h = 4;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w * 3 }, (_, i) => (seed * 31 + i * 7) % 256))]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return {
    name,
    mime: 'image/png',
    bytes: Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
    ]),
  };
};
