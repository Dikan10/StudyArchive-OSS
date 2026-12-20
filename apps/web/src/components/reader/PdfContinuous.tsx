'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { ArrowSquareOut, FilePdf } from '@/components/icons';
import { startPdf } from '@/lib/pdfjs';
import { useFitWidth, useReading, type ContinuousProps } from './useReading';

/** Pages drawn at the same moment. More would show pages sooner but can stall a phone. */
const MAX_DRAWING = 2;

interface Drawn {
  /** The width, in CSS pixels, this page was (or is being) drawn at. */
  width: number;
  render: RenderTask | null;
  done: boolean;
}

/**
 * A whole PDF drawn by pdf.js as one long column of pages, for phones and tablets and any browser without its own PDF
 * viewer. Every page has a white sheet of its real size from the start, so the scroll bar is right and the page you
 * are on does not jump; only the pages near the window are drawn, and pages that have scrolled far away are let go,
 * so a long document does not exhaust a phone's memory. Zoom redraws the pages in view at the new size.
 *
 * Like the page-at-a-time preview, this reads the whole file with one plain GET (see lib/pdfjs.ts).
 */
export function PdfContinuous({
  getUrl,
  title,
  openHref,
  zoom,
  readingLine,
  onPages,
  onCurrent,
  registerGoTo,
}: ContinuousProps & { getUrl: () => Promise<string>; title: string; openHref: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const drawn = useRef(new Map<number, Drawn>());
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const pagesRef = useRef(onPages);
  pagesRef.current = onPages;

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [progress, setProgress] = useState<number | null>(null);
  const [aspects, setAspects] = useState<number[]>([]); // height / width of each page
  const [sizesVersion, setSizesVersion] = useState(0);

  const fit = useFitWidth(hostRef, status);
  const pageWidth = Math.round(fit * zoom);
  const count = aspects.length;

  const { goTo } = useReading({ slots, count, readingLine, onCurrent, layoutKey: pageWidth + sizesVersion * 100000 });
  useEffect(() => { registerGoTo(goTo); }, [registerGoTo, goTo]);

  // Open the document, then learn the real size of every page in the background.
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    (async () => {
      try {
        const url = await getUrl();
        task = await startPdf(url);
        if (cancelled) { void task.destroy(); return; }
        task.onProgress = ({ loaded, total }: { loaded: number; total?: number }) => {
          if (!cancelled) setProgress(total ? Math.min(loaded / total, 1) : null);
        };
        const doc = await task.promise;
        if (cancelled) return; // the cleanup below has already destroyed the loading task
        docRef.current = doc;
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        const sizes = Array.from({ length: doc.numPages }, () => first.height / first.width);
        setAspects(sizes.slice());
        pagesRef.current(doc.numPages);
        setStatus('ready');
        let changed = 0;
        for (let n = 2; n <= doc.numPages; n++) {
          const view = (await doc.getPage(n)).getViewport({ scale: 1 });
          if (cancelled) return;
          const aspect = view.height / view.width;
          if (Math.abs(aspect - sizes[n - 1]!) > 0.001) { sizes[n - 1] = aspect; changed++; }
          if (changed > 0 && (changed >= 8 || n === doc.numPages)) {
            setAspects(sizes.slice());
            setSizesVersion((v) => v + 1);
            changed = 0;
          }
        }
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      docRef.current = null;
      void task?.destroy();
      drawn.current.clear();
    };
  }, [attempt, getUrl]);

  // Draw the pages near the window, and let go of the ones that are far away.
  useEffect(() => {
    const doc = docRef.current;
    if (status !== 'ready' || !doc || count === 0 || pageWidth < 120) return;
    let disposed = false;
    const queue: number[] = [];
    let active = 0;
    // Sharp on high-density screens, with a ceiling so a large page cannot exhaust a phone's memory.
    const density = Math.min(window.devicePixelRatio || 1, 2);

    const draw = async (n: number) => {
      const slot = slots.current[n - 1];
      const entry = drawn.current.get(n);
      if (!slot || !entry || entry.width !== pageWidth) return;
      try {
        const page = await doc.getPage(n);
        if (disposed || drawn.current.get(n) !== entry) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min((pageWidth / base.width) * density, 3000 / base.width) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = 'doc-image block size-full';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${title}, page ${n} of ${doc.numPages}`);
        entry.render = page.render({ canvas, viewport });
        await entry.render.promise;
        if (disposed || drawn.current.get(n) !== entry) return;
        slot.replaceChildren(canvas);
        entry.done = true;
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') console.error(`Could not draw page ${n}`, err);
      }
    };

    const pump = () => {
      while (!disposed && active < MAX_DRAWING && queue.length > 0) {
        const n = queue.shift()!;
        active++;
        void draw(n).finally(() => { active--; pump(); });
      }
    };

    const want = (n: number) => {
      const existing = drawn.current.get(n);
      if (existing && existing.width === pageWidth) return; // already drawn, or on its way, at this size
      existing?.render?.cancel();
      drawn.current.set(n, { width: pageWidth, render: null, done: false });
      queue.push(n);
      pump();
    };

    const release = (n: number) => {
      const existing = drawn.current.get(n);
      if (!existing) return;
      existing.render?.cancel();
      drawn.current.delete(n);
      const queued = queue.indexOf(n);
      if (queued >= 0) queue.splice(queued, 1);
      slots.current[n - 1]?.replaceChildren();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const n = Number((entry.target as HTMLElement).dataset.page);
          if (entry.isIntersecting) want(n); else release(n);
        }
      },
      { rootMargin: '120% 0px' },
    );
    slots.current.forEach((el) => el && observer.observe(el));

    return () => {
      disposed = true;
      observer.disconnect();
      queue.length = 0;
      // Pages that were still being drawn start again next time. Finished ones stay until they are replaced or let go.
      for (const [n, entry] of drawn.current) {
        if (!entry.done) { entry.render?.cancel(); drawn.current.delete(n); }
      }
    };
  }, [status, count, pageWidth, title]);

  const retry = () => { setStatus('loading'); setProgress(null); setAttempt((a) => a + 1); };

  if (status === 'error') {
    return (
      <div ref={hostRef} role="alert" className="grid min-h-[20rem] place-content-center justify-items-center gap-3 p-8 text-center">
        <FilePdf size={32} aria-hidden="true" className="text-coral-text" />
        <p className="font-bold">This document did not load</p>
        <p className="max-w-[40ch] text-ink-2">Check your connection and try again, or open the PDF in a new tab. You can also download it.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-secondary" onClick={retry}>Try again</button>
          <a href={openHref} target="_blank" rel="noopener noreferrer" className="btn btn-secondary no-underline">
            Open PDF in a new tab<ArrowSquareOut size={18} aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div ref={hostRef} className="reader-host">
      {status === 'loading' ? (
        <div role="status" className="mx-auto grid max-w-sm gap-3 py-16 text-center">
          <p className="font-medium">Loading the document{progress !== null ? ` (${Math.round(progress * 100)}%)` : ''}…</p>
          <div className="progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${progress ?? 0.05})` }} />
          </div>
          <p className="type-small text-ink-2">A long document can take a moment on a slow connection.</p>
        </div>
      ) : (
        <>
          <div
            className="grid gap-4"
            style={{ width: pageWidth, marginInline: pageWidth <= fit + 1 ? 'auto' : undefined }}
          >
            {aspects.map((aspect, i) => (
              <div
                key={i}
                ref={(el) => { slots.current[i] = el; }}
                data-page={i + 1}
                className="reader-page"
                style={{ width: pageWidth, height: Math.round(pageWidth * aspect) }}
              />
            ))}
          </div>
          <p className="type-small mt-6 text-center text-ink-2">
            Not showing properly?{' '}
            <a href={openHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
              Open the PDF in a new tab<ArrowSquareOut size={14} aria-hidden="true" />
            </a>
          </p>
        </>
      )}
    </div>
  );
}
