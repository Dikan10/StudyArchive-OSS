'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight } from '@/components/icons';
import { StatusChip } from '@/components/admin/StatusChip';
import { useAdminData } from '@/components/admin/useAdminData';
import { EmptyState, ErrorState } from '@/components/States';
import { RowsSkeleton } from '@/components/Skeletons';
import { formatDate, plural } from '@/lib/format';
import { reasonLabel, type Paged, type ResourceSummary } from '@/lib/types';

type Row = ResourceSummary & { reportCount: number; reasons: Record<string, number> };

const FILTERS = [
  { value: 'needs_review', label: 'Needs review', empty: 'Nothing needs review. Flagged and hidden resources appear here.' },
  { value: 'flagged', label: 'Flagged', empty: 'No resources are flagged.' },
  { value: 'temporarily_hidden', label: 'Temporarily hidden', empty: 'No resources are hidden.' },
  { value: 'reported', label: 'Reported, still published', empty: 'No published resources have reports.' },
  { value: 'published', label: 'All published', empty: 'No resources are published yet.' },
  { value: 'deleted', label: 'Deleted', empty: 'No resources have been deleted.' },
] as const;

export default function AdminQueuePage() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]['value']>('needs_review');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAdminData<Paged<Row>>(`/admin/resources?status=${status}&page=${page}`);
  const filter = FILTERS.find((f) => f.value === status)!;

  return (
    <>
      <header className="mb-6 grid gap-2">
        <h1 className="type-h1">Review queue</h1>
        <p className="type-body text-ink-2">Open a resource to read its reports, inspect the document and decide what happens next.</p>
      </header>

      <div role="group" aria-label="Filter resources" className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={status === f.value} className="filter-link cursor-pointer bg-transparent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
            onClick={() => { setStatus(f.value); setPage(1); }}>
            {f.label}
          </button>
        ))}
      </div>

      {loading && !data ? <RowsSkeleton label="Loading resources" />
        : error ? <ErrorState message={error.message} onRetry={reload} />
        : data && data.items.length === 0 ? <EmptyState title={filter.empty} />
        : data && (
          <div aria-live="polite" className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <p className="type-small mb-3 text-ink-2 tabular">{plural(data.total, 'resource')}</p>
            <ul className="index-list">
              {data.items.map((r) => (
                <li key={r.id} className="index-row">
                  <div className="grid gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip status={r.status} />
                      <span className="chip tabular">{plural(r.reportCount, 'report')}</span>
                    </div>
                    <Link href={`/admin/resources/${r.id}`} className="row-link type-h3">{r.name}</Link>
                    <p className="type-small text-ink-2"><span className="type-tag me-1">{r.courseCode}</span> · {r.courseTitle}</p>
                    {Object.keys(r.reasons).length > 0 && (
                      <p className="type-small text-ink-2">
                        {Object.entries(r.reasons).map(([k, n]) => `${reasonLabel(k)} (${n})`).join(', ')}
                      </p>
                    )}
                    <p className="type-small text-subtle">Shared by {r.contributorName} on {formatDate(r.createdAt)}</p>
                  </div>
                  <ArrowRight size={20} aria-hidden="true" className="row-arrow" />
                </li>
              ))}
            </ul>
            {Math.ceil(data.total / data.pageSize) > 1 && (
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <p className="type-small order-last basis-full text-center tabular text-ink-2 sm:order-none sm:basis-auto">Page {data.page} of {Math.ceil(data.total / data.pageSize)}</p>
                <button type="button" className="btn btn-secondary" disabled={page >= Math.ceil(data.total / data.pageSize)} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
    </>
  );
}
