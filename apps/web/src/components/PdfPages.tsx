'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { ArrowLeft, ArrowRight, ArrowSquareOut, FilePdf } from '@/components/icons';

/**
 * PDF preview drawn by pdf.js, one page at a time, for phones and tablets: Chrome on Android has no PDF viewer of
 * its own, and iPhones show only a PDF's first page in a frame. Desktop browsers keep their built-in viewer
 * (see ResourceViewer), so this code is fetched only where it is needed.
 *
 * pdf.js is imported inside an effect, so it never loads on the server. Range requests are switched off: the whole
 * file is read with one plain GET, which needs no CORS preflight (the bucket only has to allow GET from this site).
 * Pages are drawn onto a fresh canvas and swapped in when finished, so changing page never flashes or draws twice
 * onto the same canvas.
 */
export function PdfPages({ getUrl, openHref, title }: { getUrl: () => Promise<string>; openHref: string; title: string }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pages, setPages] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [width, setWidth] = useState(0);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const slotRef = useRef<HTMLDivElement>(null);

  // Open the document.
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    (async () => {
      try {
        const url = await getUrl();
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
        task = pdfjs.getDocument({
          url,
          wasmUrl: '/pdfjs/wasm/',
          disableRange: true,
          disableStream: true,
          disableAutoFetch: true,
          withCredentials: false,
        });
        const doc = await task.promise;
        if (cancelled) return; // the cleanup below has already destroyed the loading task
        docRef.current = doc;
        setPages(doc.numPages);
        setPageNo(1);
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      docRef.current = null;
      void task?.destroy();
    };
  }, [attempt, getUrl]);

  // Track the width the page can use, so it is redrawn when the phone turns.
  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      setWidth(Math.floor(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)));
    };
    measure();
    const observer = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(measure, 120); });
    observer.observe(el);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [status]);

  // Draw the current page.
  useEffect(() => {
    const doc = docRef.current;
    const slot = slotRef.current;
    if (status !== 'ready' || !doc || !slot || width < 120) return;
    let cancelled = false;
    let render: RenderTask | null = null;
    (async () => {
      try {
        const page = await doc.getPage(pageNo);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        // Sharp on high-density screens, with a ceiling so a large page cannot exhaust a phone's memory.
        const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale: Math.min((width / base.width) * ratio, 2400 / base.width) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${Math.round((width * base.height) / base.width)}px`;
        canvas.className = 'doc-image bg-white';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${title}, page ${pageNo} of ${doc.numPages}`);
        render = page.render({ canvas, viewport });
        await render.promise;
        if (!cancelled) slot.replaceChildren(canvas);
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') setStatus('error');
      }
    })();
    return () => { cancelled = true; render?.cancel(); };
  }, [status, pageNo, width, title]);

  const go = (n: number) => setPageNo(Math.min(Math.max(n, 1), pages));
  const retry = () => { setStatus('loading'); setAttempt((a) => a + 1); };

  return (
    <div className="grid gap-3">
      <div
        tabIndex={pages > 1 ? 0 : undefined}
        role={pages > 1 ? 'group' : undefined}
        aria-roledescription={pages > 1 ? 'page viewer' : undefined}
        aria-label={pages > 1 ? `Page ${pageNo} of ${pages}. Use the left and right arrow keys to change page.` : undefined}
        onKeyDown={(e) => {
          if (pages < 2) return;
          if (e.key === 'ArrowRight') { e.preventDefault(); go(pageNo + 1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(pageNo - 1); }
        }}
        className="relative overflow-hidden rounded-[var(--radius-box)] border-2 border-ink bg-sunken"
      >
        {status === 'error' ? (
          <div role="alert" className="grid min-h-[20rem] place-content-center justify-items-center gap-3 p-8 text-center">
            <FilePdf size={32} aria-hidden="true" className="text-coral-text" />
            <p className="font-bold">This preview did not load</p>
            <p className="max-w-[40ch] text-ink-2">Check your connection and try again, or open the PDF in a new tab. You can also download it.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-secondary" onClick={retry}>Try again</button>
              <a href={openHref} target="_blank" rel="noopener noreferrer" className="btn btn-secondary no-underline">
                Open PDF in a new tab<ArrowSquareOut size={18} aria-hidden="true" />
              </a>
            </div>
          </div>
        ) : (
          <>
            {status === 'loading' && (
              <>
                <span className="skeleton absolute inset-0 rounded-none" aria-hidden="true" />
                <p role="status" className="visually-hidden">Loading the PDF…</p>
              </>
            )}
            <div ref={slotRef} className="grid min-h-[20rem] place-items-center p-3 sm:p-6" />
          </>
        )}
      </div>

      {status === 'ready' && pages > 1 && (
        <div className="flex items-center justify-between gap-3">
          {/* Icon-only on phones (the name stays for assistive technology) so the row never outgrows the screen. */}
          <button type="button" className="btn btn-secondary" onClick={() => go(pageNo - 1)} disabled={pageNo === 1}>
            <ArrowLeft size={18} aria-hidden="true" /><span className="max-sm:sr-only">Previous page</span>
          </button>
          <p className="tabular text-sm font-medium" aria-hidden="true">Page {pageNo} of {pages}</p>
          <button type="button" className="btn btn-secondary" onClick={() => go(pageNo + 1)} disabled={pageNo === pages}>
            <span className="max-sm:sr-only">Next page</span><ArrowRight size={18} aria-hidden="true" />
          </button>
          <p role="status" className="visually-hidden">Page {pageNo} of {pages}</p>
        </div>
      )}
    </div>
  );
}
