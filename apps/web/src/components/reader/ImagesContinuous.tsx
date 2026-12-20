'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageBroken } from '@/components/icons';
import { apiUrl } from '@/lib/api';
import type { ResourceFile } from '@/lib/types';
import { useFitWidth, useReading, type ContinuousProps } from './useReading';

/**
 * A document made of photographed or scanned pages, shown as one long column in the order the contributor set. Each
 * page is as wide as the reading column times the zoom. The images load as they come near the window.
 */
export function ImagesContinuous({
  files,
  title,
  zoom,
  readingLine,
  onPages,
  onCurrent,
  registerGoTo,
}: ContinuousProps & { files: ResourceFile[]; title: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const [state, setState] = useState<Record<string, 'ok' | 'error'>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});

  const fit = useFitWidth(hostRef, 0);
  const pageWidth = Math.round(fit * zoom);
  const count = files.length;

  useEffect(() => { onPages(count); }, [count, onPages]);
  const { goTo } = useReading({ slots, count, readingLine, onCurrent, layoutKey: pageWidth });
  useEffect(() => { registerGoTo(goTo); }, [registerGoTo, goTo]);

  return (
    <div ref={hostRef} className="reader-host">
      <div className="grid gap-4" style={{ width: pageWidth > 0 ? pageWidth : '100%', marginInline: pageWidth <= fit + 1 ? 'auto' : undefined }}>
        {files.map((file, i) => (
          <div
            key={file.id}
            ref={(el) => { slots.current[i] = el; }}
            data-page={i + 1}
            className="reader-page"
            // Until the image arrives the sheet has a typical page's height, so the scroll bar is about right.
            style={{ width: pageWidth > 0 ? pageWidth : '100%', minHeight: state[file.id] === 'ok' ? undefined : Math.round((pageWidth || 320) * 1.3) }}
          >
            {state[file.id] === 'error' ? (
              <div role="alert" className="grid place-content-center justify-items-center gap-3 p-8 text-center">
                <ImageBroken size={32} aria-hidden="true" className="text-coral-text" />
                <p className="font-bold">Page {i + 1} did not load</p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setState((s) => { const n = { ...s }; delete n[file.id]; return n; });
                    setAttempts((a) => ({ ...a, [file.id]: (a[file.id] ?? 0) + 1 }));
                  }}
                >
                  Try again
                </button>
              </div>
            ) : (
              // Plain img: the source is a signed redirect from the API, not an optimisable static asset.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={attempts[file.id] ?? 0}
                src={apiUrl(file.viewPath)}
                alt={`${title}, page ${i + 1} of ${count}`}
                loading={i < 2 ? 'eager' : 'lazy'}
                decoding="async"
                onLoad={() => setState((s) => ({ ...s, [file.id]: 'ok' }))}
                onError={() => setState((s) => ({ ...s, [file.id]: 'error' }))}
                className="doc-image block h-auto w-full"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
