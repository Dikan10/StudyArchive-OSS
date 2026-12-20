// Copies the pdf.js worker and its image decoders from node_modules into public/pdfjs, so the browser loads them
// from this site (same origin) and they always match the installed pdf.js version. Runs before `dev` and `build`.
// The output folder is generated and git-ignored.
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pdfjs = dirname(require.resolve('pdfjs-dist/package.json'));
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pdfjs');

mkdirSync(join(out, 'wasm'), { recursive: true });
// The legacy build matches the legacy entry point the viewer imports (it also runs on older phones).
cpSync(join(pdfjs, 'legacy', 'build', 'pdf.worker.min.mjs'), join(out, 'pdf.worker.min.mjs'));
// Decoders for JPEG 2000 and JBIG2 page scans, and for ICC colour profiles. Plain JPEG scans need none of them.
for (const file of ['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm']) cpSync(join(pdfjs, 'wasm', file), join(out, 'wasm', file));
console.log('pdf.js worker and decoders copied to public/pdfjs');
