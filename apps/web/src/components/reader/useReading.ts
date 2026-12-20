'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';

/** The widest a page gets at 100% zoom. Wider than this a page is no easier to read, and the file is heavier to draw. */
export const MAX_FIT_WIDTH = 960;

/** What the two continuous readers (PDF pages and image pages) are told by the toolbar, and report back to it. */
export interface ContinuousProps {
  /** 1 means a page as wide as the reading column; 2 means twice that. */
  zoom: number;
  /** The distance from the top of the window to the line the reader is reading at (just under the toolbar). */
  readingLine: () => number;
  onPages: (pages: number) => void;
  onCurrent: (page: number) => void;
  /** Hands the toolbar a function that scrolls to a page. */
  registerGoTo: (goTo: (page: number) => void) => void;
}

/** The width a page has at 100% zoom: the reading column, up to MAX_FIT_WIDTH. Re-measured when the window changes. */
export function useFitWidth(ref: RefObject<HTMLElement | null>, dependency: unknown): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      setWidth(Math.min(Math.floor(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), MAX_FIT_WIDTH));
    };
    measure();
    const observer = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(measure, 100); });
    observer.observe(el);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [ref, dependency]);
  return width;
}

/**
 * What a continuous reader needs from the window it scrolls in: which page is at the reading line (for "Page 3 of 12"),
 * jumping to a page, and keeping the same place when zoom or page sizes change the height of everything above it.
 * `layoutKey` must change whenever the pages change size.
 */
export function useReading({
  slots,
  count,
  readingLine,
  onCurrent,
  layoutKey,
}: {
  slots: MutableRefObject<(HTMLElement | null)[]>;
  count: number;
  readingLine: () => number;
  onCurrent: (page: number) => void;
  layoutKey: number;
}): { goTo: (page: number) => void } {
  const anchor = useRef({ page: 1, ratio: 0 });
  const lineRef = useRef(readingLine);
  const currentRef = useRef(onCurrent);
  lineRef.current = readingLine;
  currentRef.current = onCurrent;

  // Follow the scroll: the first page that ends below the reading line is the page being read.
  useEffect(() => {
    if (count === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = lineRef.current();
      for (let i = 0; i < count; i++) {
        const el = slots.current[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom > y || i === count - 1) {
          anchor.current = { page: i + 1, ratio: Math.min(Math.max((y - rect.top) / Math.max(rect.height, 1), 0), 1) };
          currentRef.current(i + 1);
          return;
        }
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [count, slots]);

  // Zoom changes how tall everything is. Put the line back on the same spot of the same page.
  useLayoutEffect(() => {
    const a = anchor.current;
    const el = slots.current[a.page - 1];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const delta = rect.top + a.ratio * rect.height - lineRef.current();
    if (Math.abs(delta) > 1) window.scrollBy(0, delta);
  }, [layoutKey, slots]);

  // Scrolls so the page starts just under the toolbar. Worked out here, not with scrollIntoView, which would also add
  // the site's own scroll padding and the toolbar's height, which differs between phones and desktops.
  const goTo = useCallback((page: number) => {
    const el = slots.current[Math.min(Math.max(page, 1), count) - 1];
    if (!el) return;
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - lineRef.current() + 8, behavior: 'auto' });
  }, [count, slots]);

  return { goTo };
}
