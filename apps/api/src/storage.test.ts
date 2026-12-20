import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { storageClientOptions } from './storage.js';

const client = new S3Client(
  storageClientOptions({ endpoint: 'https://example.r2.cloudflarestorage.com', region: 'auto', accessKeyId: 'id', secretAccessKey: 'secret' }),
);

const names = (url: string) => [...new URL(url).searchParams.keys()].map((k) => k.toLowerCase());

test('storage addresses carry no checksum settings, which Cloudflare R2 rejects with SignatureDoesNotMatch', async () => {
  // The first deployment's uploads all failed because the address held x-amz-checksum-crc32 for an empty body.
  const put = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: 'bucket', Key: 'resources/a/b.pdf', ContentType: 'application/pdf', ContentLength: 899 }),
    { expiresIn: 600, signableHeaders: new Set(['content-type', 'content-length']) },
  );
  assert.ok(names(put).includes('x-amz-signature'), 'the address is signed');
  assert.deepEqual(names(put).filter((n) => n.includes('checksum')), [], `unexpected settings in ${names(put).join(', ')}`);

  const get = await getSignedUrl(client, new GetObjectCommand({ Bucket: 'bucket', Key: 'resources/a/b.pdf' }), { expiresIn: 300 });
  assert.deepEqual(names(get).filter((n) => n.includes('checksum')), []);
});
