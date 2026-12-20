'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowSquareOut, DownloadSimple, FileDoc, FilePpt, ImageBroken } from '@/components/icons';
import { apiUrl } from '@/lib/api';
import { OFFICE_LABEL, documentKind, isOffice } from '@/lib/documentKind';
import type { ResourceFile } from '@/lib/types';
import { PdfPages } from './PdfPages';

/**
 * In-browser preview. On a desktop a PDF renders in the browser's own viewer. On phones and tablets (where Chrome
 * on Android has no viewer and iPhones show only the first page) and in any browser that says it has no PDF viewer,
 * pdf.js draws it instead. Images show one page at a time, in the order the contributor set, with previous/next
 * controls. `absolute` is true for URLs that are already complete (admin storage URLs). `preferPdfJs` is the
 * server's guess from the request headers, so a phone never loads the embedded frame first; the browser then
 * confirms it.
 *
 * Nothing here depends on hydration timing: the PDF frame and the image are in the
 * server-rendered HTML, so a preview appears even before React has hydrated.
 */
export function ResourceViewer({
  files,
  title,
  absolute = false,
  preferPdfJs = false,
  index,
  onIndexChange,
}: {
  files: ResourceFile[];
  title: string;
  absolute?: boolean;
  preferPdfJs?: boolean;
  index: number;
  onIndexChange: (index: number) => void;
}) {
  const urlFor = (f: ResourceFile) => (absolute ? f.viewPath : apiUrl(f.viewPath));
  const file = files[index];
  const isPdf = file?.mimeType === 'application/pdf';
  const total = files.length;

  // Image load state belongs to one specific file and attempt, so changing page can never inherit a stale result.
  const [attemptNo, setAttemptNo] = useState(0);
  const key = file ? `${file.id}-${attemptNo}` : '';
  const [result, setResult] = useState<{ key: string; state: 'ready' | 'error' } | null>(null);
  const [usePdfJs, setUsePdfJs] = useState(preferPdfJs);
  const imgRef = useRef<HTMLImageElement>(null);

  const status: 'loading' | 'ready' | 'error' = result?.key === key ? result.state : 'loading';

  // Touch-first devices, and any browser that says it has no PDF viewer, get pdf.js; desktop browsers keep their own.
  useEffect(() => {
    setUsePdfJs(navigator.pdfViewerEnabled === false || window.matchMedia('(pointer: coarse)').matches);
  }, []);

  // pdf.js reads the bytes with fetch(), so on public pages it first asks the API for the signed storage URL as JSON
  // (following the /view redirect from JavaScript would fail the storage CORS check). Admin pages already hold one.
  const getPdfUrl = useCallback(async () => {
    if (!file) throw new Error('no file');
    if (absolute || !file.viewLinkPath) return file.viewPath;
    const res = await fetch(apiUrl(file.viewLinkPath), { cache: 'no-store' });
    if (!res.ok) throw new Error('preview link unavailable');
    return ((await res.json()) as { url: string }).url;
  }, [absolute, file]);

  // The server-rendered <img> can finish, or fail, before React attaches onLoad/onError while hydrating.
  // Those events are then gone for good, so look at the element once it is mounted.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) setResult({ key, state: img.naturalWidth > 0 ? 'ready' : 'error' });
  }, [key]);

  const go = (next: number) => onIndexChange(Math.min(Math.max(next, 0), total - 1));

  if (!file) {
    return <div className="notice notice-danger" role="alert">This resource has no files to preview.</div>;
  }

  // A browser cannot show a Word or PowerPoint file. The reviewer downloads it to check it.
  const kind = documentKind([file]);
  if (isOffice(kind)) {
    const { name } = OFFICE_LABEL[kind];
    const Icon = kind === 'word' ? FileDoc : FilePpt;
    return (
      <section aria-label={`File of ${title}`} className="grid justify-items-center gap-3 rounded-[var(--radius-box)] border-2 border-ink bg-sunken p-6 text-center">
        <Icon size={48} aria-hidden="true" />
        <p className="type-title">{name}</p>
        <p className="break-all text-ink-2">{file.fileName}</p>
        <p className="type-small text-ink-2">A {name} cannot be previewed here. Download it to check it.</p>
        <a href={urlFor(file)} download={file.fileName} className="btn btn-secondary no-underline">
          <DownloadSimple size={20} aria-hidden="true" />Download to check it
        </a>
      </section>
    );
  }

  if (isPdf && usePdfJs) {
    return (
      <section aria-label={`Preview of ${title}`} className="grid gap-3">
        <PdfPages getUrl={getPdfUrl} openHref={urlFor(file)} title={title} />
        <p className="type-small text-ink-2">
          Not seeing the PDF?{' '}
          <a href={urlFor(file)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
            Open it in a new tab<ArrowSquareOut size={14} aria-hidden="true" />
          </a>
        </p>
      </section>
    );
  }

  return (
    <section aria-label={`Preview of ${title}`} className="grid gap-3">
      <div
        tabIndex={total > 1 ? 0 : undefined}
        role={total > 1 ? 'group' : undefined}
        aria-roledescription={total > 1 ? 'page viewer' : undefined}
        aria-label={total > 1 ? `Page ${index + 1} of ${total}. Use the left and right arrow keys to change page.` : undefined}
        onKeyDown={(e) => {
          if (total < 2) return;
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
        }}
        className="relative overflow-hidden rounded-[var(--radius-box)] border-2 border-ink bg-sunken"
      >
        {!isPdf && status === 'loading' && <span className="skeleton absolute inset-0 rounded-none" aria-hidden="true" />}

        {isPdf ? (
          <iframe
            src={urlFor(file)}
            title={`${title} (PDF)`}
            className="relative block h-[70dvh] min-h-[28rem] w-full bg-transparent"
          />
        ) : status === 'error' ? (
          <div role="alert" className="grid min-h-[20rem] place-content-center justify-items-center gap-3 p-8 text-center">
            <ImageBroken size={32} aria-hidden="true" className="text-coral-text" />
            <p className="font-bold">This preview did not load</p>
            <p className="text-ink-2">Check your connection and try again. You can also download the file.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setAttemptNo((a) => a + 1)}>Try again</button>
          </div>
        ) : (
          <div className="viewer-page relative grid min-h-[20rem] place-items-center p-3 sm:p-6" key={key}>
            {/* Plain img: the source is a signed redirect from the API, not an optimisable static asset. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={urlFor(file)}
              alt={`${title}, page ${index + 1} of ${total}`}
              onLoad={() => setResult({ key, state: 'ready' })}
              onError={() => setResult({ key, state: 'error' })}
              className="doc-image mx-auto h-auto max-h-[80dvh] w-auto max-w-full rounded-[4px] bg-white"
            />
          </div>
        )}
      </div>

      {isPdf && (
        <p className="type-small text-ink-2">
          Not seeing the PDF?{' '}
          <a href={urlFor(file)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
            Open it in a new tab<ArrowSquareOut size={14} aria-hidden="true" />
          </a>
        </p>
      )}

      {total > 1 && (
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-3">
            {/* Icon-only on phones (the name stays for assistive technology) so the row never outgrows the screen. */}
            <button type="button" className="btn btn-secondary" onClick={() => go(index - 1)} disabled={index === 0}>
              <ArrowLeft size={18} aria-hidden="true" /><span className="max-sm:sr-only">Previous page</span>
            </button>
            <p className="tabular text-sm font-medium" aria-hidden="true">Page {index + 1} of {total}</p>
            <button type="button" className="btn btn-secondary" onClick={() => go(index + 1)} disabled={index === total - 1}>
              <span className="max-sm:sr-only">Next page</span><ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
          <ol className="flex gap-2 overflow-x-auto pb-2" aria-label="Pages">
            {files.map((f, i) => (
              <li key={f.id} className="flex-none">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Go to page ${i + 1}`}
                  aria-current={i === index ? 'true' : undefined}
                  className="tabular grid size-11 cursor-pointer place-items-center rounded-full border-2 border-control-line text-sm font-medium text-ink transition-colors duration-150 hover:border-ink hover:bg-sunken aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-paper"
                >
                  {i + 1}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
