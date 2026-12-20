import { PDFDocument } from 'pdf-lib';
import { config } from '../config.js';
import { query } from '../db.js';
import { readObject, writeObject } from '../storage.js';

const PAGE_WIDTH = 595; // A4 width in points; height follows the image aspect ratio
// Images fetched from storage at the same time. Each is at most MAX_FILE_BYTES, so this also caps the memory used.
const READ_AT_ONCE = 5;

/**
 * Builds (once) a single PDF from a multi-image resource, in page order, and
 * stores it in object storage so repeat downloads are cheap.
 *
 * Publishing a multi-image resource calls this straight away (see completeUpload), so the first student to press
 * Download does not wait for it. It stays here as the fallback if that attempt failed.
 */
export async function ensureCombinedPdf(resourceId: string, existingKey: string | null): Promise<string> {
  if (existingKey) return existingKey;

  const files = await query<{ storage_key: string; mime_type: string }>(
    'select storage_key, mime_type from resource_files where resource_id = $1 order by page_order',
    [resourceId],
  );
  const pdf = await PDFDocument.create();
  // Each fetch is a round trip to storage, so a few images are fetched together. Every group is added to the PDF in
  // page order and then released before the next one is fetched.
  for (let i = 0; i < files.length; i += READ_AT_ONCE) {
    const group = files.slice(i, i + READ_AT_ONCE);
    const bytes = await Promise.all(group.map((f) => readObject(f.storage_key, config.limits.maxFileBytes)));
    for (let j = 0; j < group.length; j++) {
      const image = group[j]!.mime_type === 'image/png' ? await pdf.embedPng(bytes[j]!) : await pdf.embedJpg(bytes[j]!);
      const height = (image.height / image.width) * PAGE_WIDTH;
      const page = pdf.addPage([PAGE_WIDTH, height]);
      page.drawImage(image, { x: 0, y: 0, width: PAGE_WIDTH, height });
    }
  }
  const key = `generated/${resourceId}.pdf`;
  await writeObject(key, Buffer.from(await pdf.save()), 'application/pdf');
  await query('update resources set download_pdf_key = $2 where id = $1', [resourceId, key]);
  return key;
}
