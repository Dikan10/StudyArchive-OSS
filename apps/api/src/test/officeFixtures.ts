// Small Word and PowerPoint files for the tests. A .docx or .pptx is a ZIP of XML parts, so those are real, valid
// packages (stored without compression) that the library's own checks accept. The older .doc and .ppt formats are
// built differently, and these are NOT real Word or PowerPoint files: they carry only the two things the checks look
// for, an OLE2 header and the name of the stream that Word or PowerPoint writes. Try a real .doc and .ppt by hand.

export interface OfficeFixture { name: string; mime: string; bytes: Buffer }

export const WORD_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const POWERPOINT_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const LEGACY_WORD_MIME = 'application/msword';
export const LEGACY_POWERPOINT_MIME = 'application/vnd.ms-powerpoint';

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

/** A ZIP file holding the given entries, stored without compression. */
export function zipOf(entries: Record<string, string | Buffer>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = typeof content === 'string' ? Buffer.from(content) : content;
    const nameBytes = Buffer.from(name);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // method: stored
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(0x21, 12); // date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); // compressed size
    local.writeUInt32LE(data.length, 22); // size
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28); // extra length
    parts.push(local, nameBytes, data);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // made by
    entry.writeUInt16LE(20, 6); // version needed
    entry.writeUInt16LE(0, 8); // flags
    entry.writeUInt16LE(0, 10); // method
    entry.writeUInt16LE(0, 12); // time
    entry.writeUInt16LE(0x21, 14); // date
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt16LE(0, 30); // extra length
    entry.writeUInt16LE(0, 32); // comment length
    entry.writeUInt16LE(0, 34); // disk
    entry.writeUInt16LE(0, 36); // internal attributes
    entry.writeUInt32LE(0, 38); // external attributes
    entry.writeUInt32LE(offset, 42); // where the local header is
    central.push(entry, nameBytes);

    offset += local.length + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(central);
  const count = Object.keys(entries).length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const PACKAGE_PARTS = {
  '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
};

/** A real .docx package. The seed is in its text, so the bytes (and the file hash) differ for every seed. */
export const docx = (seed: string, name = `${seed}.docx`): OfficeFixture => ({
  name,
  mime: WORD_MIME,
  bytes: zipOf({ ...PACKAGE_PARTS, 'word/document.xml': `<w:document><w:body><w:p><w:r><w:t>${seed}</w:t></w:r></w:p></w:body></w:document>` }),
});

/** A real .pptx package. */
export const pptx = (seed: string, name = `${seed}.pptx`): OfficeFixture => ({
  name,
  mime: POWERPOINT_MIME,
  bytes: zipOf({
    ...PACKAGE_PARTS,
    'ppt/presentation.xml': '<p:presentation/>',
    'ppt/slides/slide1.xml': `<p:sld><p:cSld><p:spTree><a:t>${seed}</a:t></p:spTree></p:cSld></p:sld>`,
  }),
});

/** A .docx that carries a macro project: what a renamed .docm looks like. */
export const docxWithMacros = (seed: string, name = `${seed}.docx`): OfficeFixture => ({
  name,
  mime: WORD_MIME,
  bytes: zipOf({ ...PACKAGE_PARTS, 'word/document.xml': `<w:document>${seed}</w:document>`, 'word/vbaProject.bin': Buffer.from('VBA project') }),
});

/** A spreadsheet package: a ZIP of the same kind as a .docx, but not a Word document. */
export const xlsxBytes = (seed: string): Buffer => zipOf({ ...PACKAGE_PARTS, 'xl/workbook.xml': `<workbook>${seed}</workbook>` });

/** A ZIP file that is no Office document at all. */
export const plainZipBytes = (seed: string): Buffer => zipOf({ 'readme.txt': `Just a zip ${seed}` });

type Stream = 'WordDocument' | 'PowerPoint Document' | 'Workbook';

/** The older format: an OLE2 header, then the name of the stream Word or PowerPoint writes. Not a real Office file. */
export function oleBytes(stream: Stream, seed: string, opts: { macros?: boolean } = {}): Buffer {
  return Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(504), // the rest of the 512-byte header
    Buffer.from(stream, 'utf16le'),
    opts.macros ? Buffer.from('_VBA_PROJECT', 'utf16le') : Buffer.alloc(0),
    Buffer.from(seed),
    Buffer.alloc(1024),
  ]);
}

export const doc = (seed: string, name = `${seed}.doc`, opts: { macros?: boolean } = {}): OfficeFixture => ({
  name,
  mime: LEGACY_WORD_MIME,
  bytes: oleBytes('WordDocument', seed, opts),
});

export const ppt = (seed: string, name = `${seed}.ppt`, opts: { macros?: boolean } = {}): OfficeFixture => ({
  name,
  mime: LEGACY_POWERPOINT_MIME,
  bytes: oleBytes('PowerPoint Document', seed, opts),
});
