import { createHash } from 'node:crypto';
import net from 'node:net';
import { config } from './config.js';

export type FileKind = 'pdf' | 'jpeg' | 'png' | 'docx' | 'doc' | 'pptx' | 'ppt';

export const KIND_MIME: Record<FileKind, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
};

export const KIND_EXT: Record<FileKind, string> = { pdf: 'pdf', jpeg: 'jpg', png: 'png', docx: 'docx', doc: 'doc', pptx: 'pptx', ppt: 'ppt' };

/** What a person is told a file is, as in "is not a real Word document". */
export const KIND_LABEL: Record<FileKind, string> = {
  pdf: 'PDF',
  jpeg: 'image',
  png: 'image',
  docx: 'Word document',
  doc: 'Word document',
  pptx: 'PowerPoint presentation',
  ppt: 'PowerPoint presentation',
};

export const isImageKind = (kind: FileKind): boolean => kind === 'jpeg' || kind === 'png';

/** Word and PowerPoint files. A browser cannot show them, so students download them and open them in Office. */
export const isOfficeKind = (kind: FileKind): boolean => kind === 'docx' || kind === 'doc' || kind === 'pptx' || kind === 'ppt';

// Maps, not objects: a file called "x.constructor" must not find something on Object.prototype.
const EXTENSIONS = new Map<string, FileKind>([
  ['pdf', 'pdf'],
  ['jpg', 'jpeg'],
  ['jpeg', 'jpeg'],
  ['png', 'png'],
  ['docx', 'docx'],
  ['doc', 'doc'],
  ['pptx', 'pptx'],
  ['ppt', 'ppt'],
]);

const MIME_TYPES = new Map<string, FileKind>([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpeg'],
  ['image/jpg', 'jpeg'],
  ['image/png', 'png'],
  [KIND_MIME.docx, 'docx'],
  [KIND_MIME.doc, 'doc'],
  [KIND_MIME.pptx, 'pptx'],
  [KIND_MIME.ppt, 'ppt'],
]);

export function kindFromFileName(name: string): FileKind | null {
  return EXTENSIONS.get(name.toLowerCase().split('.').pop() ?? '') ?? null;
}

export function kindFromMime(mime: string): FileKind | null {
  return MIME_TYPES.get(mime.toLowerCase().trim()) ?? null;
}

// A computer without Office installed often gives a Word or PowerPoint file no type at all, or only a generic one.
const GENERIC_MIME_TYPES = new Set([
  '',
  'application/octet-stream',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.ms-office',
  'application/x-cfb',
]);

/**
 * Whether the type a browser declared fits the kind the file name says. A PDF or an image must say what it is. A Word or
 * PowerPoint file may also say nothing useful. The content decides in the end (see sniffKind), not the name or the type.
 */
export function mimeAgrees(kind: FileKind, declared: string): boolean {
  if (kindFromMime(declared) === kind) return true;
  return isOfficeKind(kind) && GENERIC_MIME_TYPES.has(declared.toLowerCase().trim());
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

// Older Word and PowerPoint files keep their parts as named streams. The names are written in UTF-16.
const utf16 = (text: string) => Buffer.from(text, 'utf16le');
const WORD_STREAM = utf16('WordDocument');
const POWERPOINT_STREAM = utf16('PowerPoint Document');
const VBA_STREAM = utf16('_VBA_PROJECT');

const ZIP_CENTRAL_ENTRY = 0x02014b50;
const ZIP_END_RECORD = 0x06054b50;

/**
 * The names of the entries of a ZIP file, read from its central directory without unpacking anything (so a ZIP made to
 * expand into gigabytes costs nothing here). Null when this is not a whole ZIP file: a cut-off download has no end record.
 */
export function zipEntryNames(buf: Buffer): string[] | null {
  if (buf.length < 22 || !buf.subarray(0, 4).equals(ZIP_SIGNATURE)) return null;
  // The end record is the last thing in the file, followed only by a comment of at most 65535 bytes.
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === ZIP_END_RECORD) { end = i; break; }
  }
  if (end < 0) return null;
  const count = buf.readUInt16LE(end + 10);
  const size = buf.readUInt32LE(end + 12);
  const offset = buf.readUInt32LE(end + 16);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) return null; // ZIP64: Office does not write it
  if (offset + size > end) return null;

  const names: string[] = [];
  let p = offset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > offset + size || buf.readUInt32LE(p) !== ZIP_CENTRAL_ENTRY) return null;
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    if (p + 46 + nameLength > offset + size) return null;
    names.push(buf.toString('utf8', p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

/** A .docx is a ZIP with a Word document inside; a .pptx is a ZIP with a presentation. A spreadsheet or any other ZIP is neither. */
function officeKindOfZip(names: string[] | null): 'docx' | 'pptx' | null {
  if (!names || !names.includes('[Content_Types].xml')) return null;
  if (names.includes('word/document.xml')) return 'docx';
  if (names.includes('ppt/presentation.xml')) return 'pptx';
  return null;
}

/** Detect the real file type from its content, ignoring name and declared MIME type. */
export function sniffKind(buf: Buffer): FileKind | null {
  if (buf.length >= 5 && buf.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (buf.length >= 4 && buf.subarray(0, 4).equals(ZIP_SIGNATURE)) return officeKindOfZip(zipEntryNames(buf));
  if (buf.length >= 8 && buf.subarray(0, 8).equals(OLE_SIGNATURE)) {
    if (buf.includes(WORD_STREAM)) return 'doc';
    if (buf.includes(POWERPOINT_STREAM)) return 'ppt';
  }
  return null;
}

/** Detect truncated or corrupted files where it is cheaply detectable. */
export function looksIntact(kind: FileKind, buf: Buffer): boolean {
  const tail = buf.subarray(Math.max(0, buf.length - 2048));
  switch (kind) {
    case 'pdf':
      return tail.includes('%%EOF');
    case 'jpeg':
      return tail.includes(Buffer.from([0xff, 0xd9]));
    case 'png':
      return tail.includes('IEND');
    case 'docx':
    case 'pptx':
      return zipEntryNames(buf) !== null;
    case 'doc':
    case 'ppt':
      return buf.length >= 1024 && buf.subarray(0, 8).equals(OLE_SIGNATURE);
  }
}

/**
 * Whether a Word or PowerPoint file carries macros (VBA). They run code on the computer of whoever opens the file, so a
 * file that has them is refused. A .docx or .pptx never holds macros; a file that does is a renamed .docm or .pptm.
 */
export function hasMacros(kind: FileKind, buf: Buffer): boolean {
  if (kind === 'docx' || kind === 'pptx') return (zipEntryNames(buf) ?? []).some((name) => /(^|\/)vbaProject\.bin$/i.test(name));
  if (kind === 'doc' || kind === 'ppt') return buf.includes(VBA_STREAM);
  return false;
}

export const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex');

/** Canonical manifest hash: SHA-256 over the ordered list of file hashes. */
export const manifestHash = (orderedFileHashes: string[]): string =>
  createHash('sha256').update(orderedFileHashes.join('\n')).digest('hex');

export type ScanResult = 'clean' | 'infected' | 'skipped';

/** Scan with ClamAV (clamd INSTREAM) when CLAMD_HOST is configured. */
export function scanBuffer(buf: Buffer): Promise<ScanResult> {
  const { host, port } = config.clamd;
  if (!host) return Promise.resolve('skipped');

  return new Promise<ScanResult>((resolve, reject) => {
    const socket = net.connect({ host, port });
    let response = '';
    socket.setTimeout(30_000, () => socket.destroy(new Error('Malware scan timed out')));
    socket.on('error', reject);
    socket.on('data', (d) => (response += d.toString()));
    socket.on('end', () => {
      if (response.includes('FOUND')) resolve('infected');
      else if (response.includes('OK')) resolve('clean');
      else reject(new Error(`Unexpected scanner response: ${response.trim()}`));
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const CHUNK = 64 * 1024;
      for (let i = 0; i < buf.length; i += CHUNK) {
        const part = buf.subarray(i, i + CHUNK);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
