import type { PDFDocumentLoadingTask } from 'pdfjs-dist';

/**
 * Starts loading a PDF with pdf.js. pdf.js is imported inside this call, so it never loads on the server or on a page
 * that does not draw a PDF. Range requests are off: the whole file is read with one plain GET, which needs no CORS
 * preflight (the storage bucket only has to allow GET from this site). The worker and the image decoders are copied
 * into /pdfjs by scripts/copy-pdfjs-assets.mjs, so they come from this site and match the installed version.
 * The caller owns the returned task and should destroy it when it no longer needs the document.
 */
export async function startPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  return pdfjs.getDocument({
    url,
    wasmUrl: '/pdfjs/wasm/',
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    withCredentials: false,
  });
}
