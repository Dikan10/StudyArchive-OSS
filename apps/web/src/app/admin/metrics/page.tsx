'use client';

import { useAdminData } from '@/components/admin/useAdminData';
import { RowsSkeleton } from '@/components/Skeletons';
import { ErrorState } from '@/components/States';
import { RESOURCE_TYPE_PLURAL, type ResourceType } from '@/lib/types';

interface Metrics {
  periodDays: number;
  library: { published: number; flagged: number; hidden: number; byType: { type: ResourceType; n: number }[] };
  activity: { searches: number; resourceOpens: number; documentsRead: number; downloads: number; reports: number; monthlyActiveVisitors: number };
  uploads: { succeeded: number; failed: number; duplicatesRejected: number; successRatePercent: number | null };
  conversion: { searchToOpenPercent: number | null; searchToDownloadPercent: number | null; previewToDownloadPercent: number | null };
}

const pct = (v: number | null) => (v === null ? 'No data yet' : `${v}%`);

function Group({ title, rows }: { title: string; rows: [string, string | number][] }) {
  return (
    <section className="grid gap-3">
      <h2 className="type-eyebrow">{title}</h2>
      <dl className="border-t-2 border-ink">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-6 border-b border-line-strong py-3">
            <dt className="text-ink-2">{k}</dt>
            {/* Figures are large coral numerals (Chango); a sentence such as "No data yet" stays plain text. */}
            <dd className={typeof v === 'number' || /^\d+(\.\d+)?%$/.test(v) ? 'type-numeral text-[1.75rem]' : 'text-ink-2'}>
              {typeof v === 'number' ? v.toLocaleString('en-GB') : v}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function MetricsPage() {
  const { data, error, loading, reload } = useAdminData<Metrics>('/admin/metrics');
  return (
    <>
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Metrics</h1>
        <p className="type-body text-ink-2">
          Anonymous totals from the last {data?.periodDays ?? 30} days. Visitors are counted from a monthly keyed hash, never from names or raw IP addresses.
        </p>
      </header>
      {loading && !data ? <RowsSkeleton label="Loading metrics" rows={6} />
        : error || !data ? <ErrorState message={error?.message} onRetry={reload} />
        : (
          <div className="grid gap-10 md:grid-cols-2 md:gap-x-16">
            <Group title="Library" rows={[
              ['Published resources', data.library.published],
              ...(['past_question', 'textbook', 'lecture_note'] as ResourceType[]).map((t): [string, number] => [RESOURCE_TYPE_PLURAL[t], data.library.byType.find((b) => b.type === t)?.n ?? 0]),
              ['Flagged now', data.library.flagged],
              ['Temporarily hidden now', data.library.hidden],
            ]} />
            <Group title="Activity" rows={[
              ['Monthly active visitors', data.activity.monthlyActiveVisitors],
              ['Searches', data.activity.searches],
              ['Resources opened', data.activity.resourceOpens],
              ['Documents read on the site', data.activity.documentsRead],
              ['Downloads', data.activity.downloads],
              ['Reports submitted', data.activity.reports],
            ]} />
            <Group title="Uploads" rows={[
              ['Successful uploads', data.uploads.succeeded],
              ['Failed uploads', data.uploads.failed],
              ['Duplicates rejected', data.uploads.duplicatesRejected],
              ['Upload success rate', pct(data.uploads.successRatePercent)],
            ]} />
            <Group title="Conversion" rows={[
              ['Search to resource open', pct(data.conversion.searchToOpenPercent)],
              ['Search to download', pct(data.conversion.searchToDownloadPercent)],
              ['Preview to download', pct(data.conversion.previewToDownloadPercent)],
            ]} />
          </div>
        )}
    </>
  );
}
