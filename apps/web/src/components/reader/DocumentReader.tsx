'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowSquareOut, ImageSquare, MagnifyingGlassMinus, MagnifyingGlassPlus, Warning } from '@/components/icons';
import { apiUrl } from '@/lib/api';
import type { ResourceFile } from '@/lib/types';
import { DownloadButton, useResourceDownload } from '../ResourceActions';
import { ImagesContinuous } from './ImagesContinuous';
import { PdfContinuous } from './PdfContinuous';

const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 3];

/**
 * The reader: a student reads the whole document on the site, at the size of the window.
 *
 * - A PDF on a desktop browser opens in that browser's own viewer, filling the window (it has search, text selection,
 *   print and its own zoom).
 * - A PDF on a phone or tablet, or in a browser with no PDF viewer, is drawn by pdf.js as one long column of pages.
 * - A document made of images is one long column of pages.
 * The two columns share this toolbar: where you are ("Page 3 of 12"), a jump to a page, zoom, and the download.
 * `preferPdfJs` is the server's guess from the request headers, so a phone never loads the browser's frame first; the
 * browser then confirms it.
 */
export function DocumentReader({
  resourceId,
  title,
  files,
  preferPdfJs,
  backHref,
  warning,
}: {
  resourceId: string;
  title: string;
  files: ResourceFile[];
  preferPdfJs: boolean;
  backHref: string;
  warning: string | null;
}) {
  const first = files[0];
  const isPdf = first?.mimeType === 'application/pdf';
  const [native, setNative] = useState(isPdf && !preferPdfJs);
  useEffect(() => {
    if (isPdf) setNative(!(navigator.pdfViewerEnabled === false || window.matchMedia('(pointer: coarse)').matches));
  }, [isPdf]);

  const [zoom, setZoom] = useState(1);
  const [pages, setPages] = useState(isPdf ? 0 : files.length);
  const [current, setCurrent] = useState(1);
  const [jump, setJump] = useState('');
  const goTo = useRef<(page: number) => void>(() => {});
  const registerGoTo = useCallback((fn: (page: number) => void) => { goTo.current = fn; }, []);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // The toolbar sticks to the top of the window while reading, so its height (not where it sits right now, under the
  // site header) says where the reading line is.
  const readingLine = useCallback(() => (toolbarRef.current?.offsetHeight ?? 0) + 16, []);
  const download = useResourceDownload(resourceId, false);

  const zoomIn = useCallback(() => setZoom((z) => ZOOMS.find((v) => v > z + 0.001) ?? z), []);
  const zoomOut = useCallback(() => setZoom((z) => [...ZOOMS].reverse().find((v) => v < z - 0.001) ?? z), []);

  // Keys for zoom, unless the person is typing or the browser's own viewer has the focus.
  useEffect(() => {
    if (native) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomIn(); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomOut(); }
      else if (e.key === '0') { e.preventDefault(); setZoom(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [native, zoomIn, zoomOut]);

  const getPdfUrl = useCallback(async () => {
    if (!first) throw new Error('no file');
    // pdf.js reads the bytes with fetch(), so it first asks for the signed storage address as JSON.
    const res = await fetch(apiUrl(first.viewLinkPath ?? first.viewPath), { cache: 'no-store' });
    if (!res.ok) throw new Error('view link unavailable');
    return ((await res.json()) as { url: string }).url;
  }, [first]);

  if (!first) {
    return <div className="page-container section"><div role="alert" className="notice notice-danger">This resource has no files to show.</div></div>;
  }

  const openHref = apiUrl(first.viewPath);
  const reading = !native; // the two columns below report their place; the browser's own viewer has its own controls
  const imagePage = !isPdf && files.length > 1 ? files[current - 1] : undefined;

  const submitJump = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number.parseInt(jump, 10);
    if (Number.isFinite(n)) goTo.current(Math.min(Math.max(n, 1), pages));
    setJump('');
  };

  return (
    <div data-reader>
      <div ref={toolbarRef} className="reader-toolbar">
        <div className="page-container flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <Link href={backHref} className="btn btn-secondary no-underline">
            <ArrowLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
            Back
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-base font-bold">{title}</h1>
          <DownloadButton files={files} state={download} compact />

          {/* Source order is reading and tab order: on a phone this group wraps to a second row under the buttons above. */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            {reading && pages > 0 && (
              <div className="flex items-center gap-2">
                <p className="tabular text-sm font-medium" aria-live="polite">
                  <span className="max-sm:sr-only">Page {current} of {pages}</span>
                  <span className="sm:hidden" aria-hidden="true">{current} / {pages}</span>
                </p>
                {pages > 4 && (
                  <form onSubmit={submitJump}>
                    <label className="visually-hidden" htmlFor="reader-jump">Go to page</label>
                    <input
                      id="reader-jump"
                      className="input tabular !min-h-11 !w-16 !px-2 !py-1 text-center"
                      inputMode="numeric"
                      placeholder="Page"
                      autoComplete="off"
                      value={jump}
                      onChange={(e) => setJump(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    />
                  </form>
                )}
              </div>
            )}
            {reading && (
              <div className="flex items-center gap-1" role="group" aria-label="Zoom">
                <button type="button" className="btn btn-secondary !px-3" onClick={zoomOut} disabled={zoom <= ZOOMS[0]!} aria-label="Zoom out">
                  <MagnifyingGlassMinus size={20} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-ghost min-w-[3.5rem] !px-2 tabular" onClick={() => setZoom(1)} aria-label={`Zoom ${Math.round(zoom * 100)} percent. Press to fit the page to the width.`}>
                  {Math.round(zoom * 100)}%
                </button>
                <button type="button" className="btn btn-secondary !px-3" onClick={zoomIn} disabled={zoom >= ZOOMS[ZOOMS.length - 1]!} aria-label="Zoom in">
                  <MagnifyingGlassPlus size={20} aria-hidden="true" />
                </button>
              </div>
            )}
            {imagePage && (
              <button type="button" className="btn btn-secondary max-sm:!px-3" onClick={() => download.download(imagePage.id)} disabled={download.busy !== null} aria-busy={download.busy === imagePage.id}>
                {download.busy === imagePage.id ? <span className="spinner" aria-hidden="true" /> : <ImageSquare size={20} aria-hidden="true" />}
                {/* The words go on phones and the icon stays, so the toolbar keeps to two rows. */}
                <span className="max-sm:sr-only">Download page {current}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {warning && (
        <div className="page-container pt-4">
          <div role="note" className="notice notice-warn items-start">
            <Warning size={22} aria-hidden="true" className="mt-0.5 flex-none" />
            <p>{warning}</p>
          </div>
        </div>
      )}

      {isPdf && native ? (
        <div className="page-container py-4">
          <iframe
            src={openHref}
            title={`${title} (PDF)`}
            className="block w-full rounded-[var(--radius-box)] border-2 border-ink bg-sunken"
            style={{ height: 'calc(100dvh - 8rem)', minHeight: '32rem' }}
          />
          <p className="type-small mt-3 text-ink-2">
            Not seeing the PDF?{' '}
            <a href={openHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
              Open it in a new tab<ArrowSquareOut size={14} aria-hidden="true" />
            </a>
          </p>
        </div>
      ) : isPdf ? (
        <PdfContinuous
          getUrl={getPdfUrl}
          openHref={openHref}
          title={title}
          zoom={zoom}
          readingLine={readingLine}
          onPages={setPages}
          onCurrent={setCurrent}
          registerGoTo={registerGoTo}
        />
      ) : (
        <ImagesContinuous
          files={files}
          title={title}
          zoom={zoom}
          readingLine={readingLine}
          onPages={setPages}
          onCurrent={setCurrent}
          registerGoTo={registerGoTo}
        />
      )}
    </div>
  );
}
