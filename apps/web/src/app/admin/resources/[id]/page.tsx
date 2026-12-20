'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, ArrowUUpLeft, EyeSlash, Trash, WarningCircle } from '@/components/icons';
import { StatusChip } from '@/components/admin/StatusChip';
import { useAdminData } from '@/components/admin/useAdminData';
import { Dialog } from '@/components/Dialog';
import { ResourceViewer } from '@/components/ResourceViewer';
import { PageSkeleton } from '@/components/Skeletons';
import { ErrorState } from '@/components/States';
import { useToast } from '@/components/Toast';
import { TypeBadge } from '@/components/TypeBadge';
import { Field } from '@/components/upload/Field';
import { clientApi, errorMessage } from '@/lib/api';
import { formatBytes, formatDateTime } from '@/lib/format';
import { reasonLabel, type ResourceDetail } from '@/lib/types';

interface Detail {
  resource: ResourceDetail & { reportCount: number };
  reports: { id: string; reason: string; description: string | null; status: string; createdAt: string; reviewedAt: string | null }[];
  actions: { id: string; action: string; reason: string; createdAt: string; adminEmail: string | null }[];
}

type Action = 'hide' | 'restore' | 'delete';

const COPY: Record<Action, { title: string; description: string; confirm: string; done: string }> = {
  hide: {
    title: 'Hide this resource?',
    description: 'Students will no longer be able to find, preview or download it. You can restore it later.',
    confirm: 'Hide resource',
    done: 'Resource hidden.',
  },
  restore: {
    title: 'Restore this resource?',
    description: 'It becomes available to students again and its open reports are dismissed.',
    confirm: 'Restore resource',
    done: 'Resource restored.',
  },
  delete: {
    title: 'Delete this resource permanently?',
    description: 'This removes the resource and its files from the library. You cannot undo this.',
    confirm: 'Delete permanently',
    done: 'Resource deleted.',
  },
};

const ACTION_LABEL: Record<string, string> = { flag: 'Flagged automatically', hide: 'Hidden', restore: 'Restored', delete: 'Deleted' };

export default function AdminResourcePage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useAdminData<Detail>(`/admin/resources/${id}`);
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);

  if (loading && !data) return <PageSkeleton label="Loading resource" />;
  if (error || !data) return <ErrorState message={error?.message} onRetry={reload} />;

  const { resource: r, reports, actions } = data;
  const canHide = r.status === 'published' || r.status === 'flagged';
  const canRestore = r.status === 'flagged' || r.status === 'temporarily_hidden';
  const canDelete = r.status !== 'deleted';

  function open(a: Action) { setAction(a); setReason(''); setReasonError(null); setFormError(null); }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!action) return;
    if (reason.trim().length < 5) {
      setReasonError('Give a reason of at least 5 characters.');
      document.getElementById('admin-reason')?.focus();
      return;
    }
    setBusy(true); setFormError(null);
    try {
      await clientApi(`/admin/resources/${id}/${action}`, { method: 'POST', body: { reason: reason.trim() } });
      toast.show(COPY[action].done);
      setAction(null);
      reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/admin" className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16} aria-hidden="true" />Back to review queue</Link>

      <header className="mb-8 grid justify-items-start gap-3">
        <div className="flex flex-wrap items-center gap-2"><StatusChip status={r.status} /><TypeBadge type={r.type} /></div>
        <h1 className="type-title max-w-[36ch]">{r.name}</h1>
        <p className="text-ink-2"><span className="type-tag me-1">{r.courseCode}</span> {r.courseTitle} · {r.levelName}{r.academicYear ? ` · ${r.academicYear}` : ''} · Shared by {r.contributorName}</p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] lg:gap-12">
        <div className="grid content-start gap-10">
          {r.files.length > 0 ? (
            <ResourceViewer files={r.files} title={r.name} absolute index={page} onIndexChange={setPage} />
          ) : (
            <p className="notice">This resource has no files. They were removed when it was deleted.</p>
          )}

          <section aria-labelledby="reports-heading">
            <h2 id="reports-heading" className="type-h2 mb-3">Reports <span className="tabular text-ink-3">({reports.length})</span></h2>
            {reports.length === 0 ? <p className="text-ink-2">No one has reported this resource.</p> : (
              <ul className="border-t-2 border-ink">
                {reports.map((rep) => (
                  <li key={rep.id} className="grid gap-1 border-b border-line-strong py-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{reasonLabel(rep.reason)}</span>
                      <span className="chip">{rep.status}</span>
                      <span className="type-small text-ink-2 tabular">{formatDateTime(rep.createdAt)}</span>
                    </p>
                    {rep.description && <p className="type-body text-ink-2 break-words">{rep.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-8 lg:sticky lg:top-24 lg:self-start" aria-label="Decisions and history">
          <section aria-labelledby="decide-heading" className="grid gap-3">
            <h2 id="decide-heading" className="type-eyebrow">Decision</h2>
            {r.status === 'deleted' ? <p className="text-ink-2">This resource was deleted. No further action is possible.</p> : (
              <>
                {canRestore && <button type="button" className="btn btn-primary btn-block" onClick={() => open('restore')}><ArrowUUpLeft size={20} aria-hidden="true" />Restore</button>}
                {canHide && <button type="button" className="btn btn-secondary btn-block" onClick={() => open('hide')}><EyeSlash size={20} aria-hidden="true" />Hide temporarily</button>}
                {canDelete && <button type="button" className="btn btn-danger btn-block" onClick={() => open('delete')}><Trash size={20} aria-hidden="true" />Delete permanently</button>}
              </>
            )}
            <p className="type-small text-ink-2">Reports on their own never delete a resource. Every decision needs a reason and is logged.</p>
          </section>

          <section aria-labelledby="meta-heading">
            <h2 id="meta-heading" className="type-eyebrow mb-3">Details</h2>
            <dl className="grid border-t-2 border-ink text-sm">
              {[
                ['Reports counted', String(r.reportCount)],
                ['Department', r.departmentName],
                ['College', r.collegeName],
                ['Added', formatDateTime(r.createdAt)],
                ['Files', r.files.length ? `${r.files.length} (${formatBytes(r.files.reduce((s, f) => s + f.size, 0))})` : 'None'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line-strong py-2.5"><dt className="text-ink-2">{k}</dt><dd className="text-end tabular">{v}</dd></div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="history-heading">
            <h2 id="history-heading" className="type-eyebrow mb-3">History</h2>
            {actions.length === 0 ? <p className="text-ink-2">No decisions yet.</p> : (
              <ol className="border-t-2 border-ink">
                {actions.map((a) => (
                  <li key={a.id} className="grid gap-0.5 border-b border-line-strong py-3">
                    <p className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</p>
                    <p className="type-small text-ink-2 break-words">{a.reason}</p>
                    <p className="type-small text-subtle tabular">{a.adminEmail ?? 'System'} · {formatDateTime(a.createdAt)}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

      <Dialog open={action !== null} onClose={() => setAction(null)} title={action ? COPY[action].title : ''} description={action ? COPY[action].description : undefined} dismissible={!busy}>
        {action && (
          <form onSubmit={confirm} noValidate className="grid gap-5">
            <Field id="admin-reason" label="Reason for this decision" required error={reasonError ?? undefined} hint="Recorded in the action history.">
              {(p) => <textarea {...p} className="textarea" value={reason} maxLength={500} onChange={(e) => { setReason(e.target.value); setReasonError(null); }} disabled={busy} />}
            </Field>
            {formError && <p role="alert" className="notice notice-danger"><WarningCircle size={20} aria-hidden="true" className="mt-0.5 flex-none" />{formError}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-secondary" onClick={() => setAction(null)} disabled={busy}>Cancel</button>
              <button type="submit" className={`btn ${action === 'delete' ? 'btn-danger' : 'btn-primary'}`} disabled={busy} aria-busy={busy}>
                {busy && <span className="spinner" aria-hidden="true" />}{COPY[action].confirm}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
