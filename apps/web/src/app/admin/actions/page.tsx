'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminData } from '@/components/admin/useAdminData';
import { RowsSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { formatDateTime, plural } from '@/lib/format';
import type { Paged } from '@/lib/types';

interface Row { id: string; action: string; reason: string; createdAt: string; adminEmail: string | null; resourceId: string; resourceName: string }

const LABEL: Record<string, string> = { flag: 'Flagged automatically', hide: 'Hidden', restore: 'Restored', delete: 'Deleted' };

export default function ActionHistoryPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAdminData<Paged<Row>>(`/admin/actions?page=${page}`);
  const pages = data ? Math.ceil(data.total / data.pageSize) : 1;

  return (
    <>
      <header className="mb-6 grid gap-2">
        <h1 className="type-h1">Action history</h1>
        <p className="type-body text-ink-2">Every automatic flag and every administrator decision, newest first.</p>
      </header>
      {loading && !data ? <RowsSkeleton label="Loading history" />
        : error ? <ErrorState message={error.message} onRetry={reload} />
        : data && data.items.length === 0 ? <EmptyState title="No actions yet">Decisions and automatic flags appear here once they happen.</EmptyState>
        : data && (
          <>
            <p className="type-small mb-3 text-ink-2 tabular">{plural(data.total, 'action')}</p>
            <ol className="border-t-2 border-ink">
              {data.items.map((a) => (
                <li key={a.id} className="grid gap-1 border-b border-line-strong py-4">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="chip">{LABEL[a.action] ?? a.action}</span>
                    <Link href={`/admin/resources/${a.resourceId}`} className="font-medium">{a.resourceName}</Link>
                  </p>
                  <p className="type-body text-ink-2 break-words">{a.reason}</p>
                  <p className="type-small text-subtle tabular">{a.adminEmail ?? 'System'} · {formatDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ol>
            {pages > 1 && (
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <p className="type-small order-last basis-full text-center tabular text-ink-2 sm:order-none sm:basis-auto">Page {page} of {pages}</p>
                <button type="button" className="btn btn-secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            )}
          </>
        )}
    </>
  );
}
