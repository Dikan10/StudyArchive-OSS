import Link from 'next/link';
import { ArrowLeft, ArrowRight } from '@/components/icons';

export function Pagination({
  page,
  pageSize,
  total,
  hrefFor,
}: {
  page: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    // On phones the page counter drops to its own row so the two buttons never outgrow the screen.
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-between gap-4">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" className="btn btn-secondary no-underline">
          <ArrowLeft size={18} aria-hidden="true" />Previous
        </Link>
      ) : <span />}
      <p className="type-small order-last basis-full text-center text-ink-2 tabular sm:order-none sm:basis-auto" aria-live="polite">Page {page} of {pages}</p>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} rel="next" className="btn btn-secondary no-underline">
          Next<ArrowRight size={18} aria-hidden="true" />
        </Link>
      ) : <span />}
    </nav>
  );
}
