import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config, isProd } from './config.js';
import { AppError } from './errors.js';
import { query } from './db.js';

/**
 * Test-only driver: STORAGE_DRIVER=memory keeps objects in a Map so integration tests
 * need no object-storage account. It is refused in production.
 */
const useMemory = process.env.STORAGE_DRIVER === 'memory';
if (useMemory && isProd) throw new Error('STORAGE_DRIVER=memory is for tests only and cannot run in production');
export const memoryStore = new Map<string, Buffer>();
/** URL prefix for memory-driver links. A local fake-storage server can set it so a real browser can use them. */
const memoryUrlBase = process.env.STORAGE_MEMORY_PUBLIC_URL ?? 'memory://';

/**
 * Settings for the object-storage client.
 *
 * Cloudflare R2 speaks the S3 protocol but does not accept the extra checksum that AWS's newer SDKs add by default. An
 * upload address then carries the checksum of an empty body (x-amz-checksum-crc32=AAAAAA==) and R2 answers
 * SignatureDoesNotMatch to the real upload; uploads made from the server use a streaming checksum R2 does not implement.
 * So checksums are used only when a request requires one.
 */
export function storageClientOptions(s: {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}): S3ClientConfig {
  return {
    region: s.region,
    endpoint: s.endpoint,
    credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  };
}

let client: S3Client | null = null;

function s3(): S3Client {
  const { endpoint, bucket, accessKeyId, secretAccessKey, region } = config.storage;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new AppError(503, 'storage_not_configured', 'File storage is not available right now. Try again later.');
  }
  client ??= new S3Client(storageClientOptions({ endpoint, region, accessKeyId, secretAccessKey }));
  return client;
}

const bucket = () => config.storage.bucket;

/** Content-Disposition value that is safe for any original filename. */
export function contentDisposition(kind: 'inline' | 'attachment', fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_').slice(0, 150) || 'download';
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName).slice(0, 300)}`;
}

/** Short-lived upload URL scoped to one object key, content type and size. */
export function presignUpload(key: string, mimeType: string, size: number): Promise<string> {
  if (useMemory) return Promise.resolve(`${memoryUrlBase}put/${key}`);
  return getSignedUrl(
    s3(),
    new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: mimeType, ContentLength: size }),
    { expiresIn: config.ttl.presignPut, signableHeaders: new Set(['content-type', 'content-length']) },
  );
}

/** Short-lived read URL. The browser never receives storage credentials. */
export function presignRead(
  key: string,
  opts: { disposition: 'inline' | 'attachment'; fileName: string; mimeType: string },
): Promise<string> {
  if (useMemory) {
    const params = new URLSearchParams({ disposition: opts.disposition, name: opts.fileName, type: opts.mimeType });
    return Promise.resolve(`${memoryUrlBase}get/${key}?${params}`);
  }
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: contentDisposition(opts.disposition, opts.fileName),
      ResponseContentType: opts.mimeType,
    }),
    { expiresIn: config.ttl.presignGet },
  );
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  if (useMemory) {
    const body = memoryStore.get(key);
    return body ? { size: body.length } : null;
  }
  try {
    const out = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: Number(out.ContentLength ?? 0) };
  } catch (err: any) {
    if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') return null;
    throw err;
  }
}

export async function readObject(key: string, maxBytes: number): Promise<Buffer> {
  if (useMemory) {
    const body = memoryStore.get(key);
    if (!body) throw new Error(`No such object: ${key}`);
    if (body.length > maxBytes) throw new AppError(422, 'file_too_large', 'A file is larger than the allowed size.');
    return body;
  }
  const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!out.Body) throw new Error('Empty storage response');
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of out.Body as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > maxBytes) throw new AppError(422, 'file_too_large', 'A file is larger than the allowed size.');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function writeObject(key: string, body: Buffer, mimeType: string): Promise<void> {
  if (useMemory) {
    memoryStore.set(key, body);
    return;
  }
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: mimeType }));
}

/** Deletes objects and returns the keys that could not be deleted. */
export async function tryDeleteObjects(keys: string[]): Promise<string[]> {
  if (useMemory) {
    keys.forEach((k) => memoryStore.delete(k));
    return [];
  }
  const failed: string[] = [];
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    try {
      const out = await s3().send(
        new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
      );
      failed.push(...(out.Errors ?? []).map((e) => e.Key!).filter(Boolean));
    } catch (err) {
      console.error('Object deletion failed:', (err as Error).message);
      failed.push(...batch);
    }
  }
  return failed;
}

/** Delete objects; anything that fails is recorded so the cleanup job retries it. */
export async function deleteObjects(keys: string[], reason: string): Promise<void> {
  if (keys.length === 0) return;
  await recordOrphans(await tryDeleteObjects(keys), reason);
}

async function recordOrphans(keys: string[], reason: string): Promise<void> {
  if (keys.length === 0) return;
  await query(
    `insert into orphaned_objects (storage_key, reason)
     select k, $2 from unnest($1::text[]) as k
     on conflict (storage_key) do update set deleted_at = null`,
    [keys, reason],
  ).catch((e) => console.error('Could not record orphaned objects:', e.message));
}
