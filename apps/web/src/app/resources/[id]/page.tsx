import type { Metadata } from 'next';
import { Warning } from '@/components/icons';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { ResourceWorkspace } from '@/components/ResourceWorkspace';
import { TypeBadge } from '@/components/TypeBadge';
import { formatBytes, formatDate } from '@/lib/format';
import { getOrNotFound } from '@/lib/server';
import type { ResourceDetail } from '@/lib/types';
import Link from 'next/link';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ src?: string }> };

const load = (id: string, src?: string) =>
  getOrNotFound<{ resource: ResourceDetail }>(`/resources/${encodeURIComponent(id)}${src === 'search' ? '?src=search' : ''}`);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  // Same URL as the page request, so Next dedupes the fetch and the open is counted once.
  const { resource } = await load((await params).id, (await searchParams).src);
  return { title: resource.name, description: `${resource.courseCode} ${resource.courseTitle}: ${resource.name}` };
}

export default async function ResourcePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { src } = await searchParams;
  const { resource: r } = await load(id, src);
  const totalSize = r.files.reduce((sum, f) => sum + f.size, 0);

  const details: [string, React.ReactNode][] = [
    ['Course', <Link key="c" href={`/courses/${r.courseId}`}><span className="type-code">{r.courseCode}</span> {r.courseTitle}</Link>],
    ['Level', r.levelName],
    ...(r.academicYear ? [['Academic year', <span key="y" className="tabular">{r.academicYear}</span>] as [string, React.ReactNode]] : []),
    ['Department', r.departmentName],
    ['College', r.collegeName],
    ['Shared by', <>{r.contributorName} <span className="text-subtle">(name not verified)</span></>],
    ['Added', formatDate(r.createdAt)],
    ['File', r.files.length > 1 ? `${r.files.length} images, ${formatBytes(totalSize)}` : `${r.files[0]?.fileName ?? ''}, ${formatBytes(totalSize)}`],
  ];

  return (
    <div className="page-container section">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: r.collegeName, href: `/browse/${r.collegeSlug}` },
          { label: r.departmentName, href: `/browse/${r.collegeSlug}/${r.departmentSlug}` },
          { label: r.courseCode, href: `/courses/${r.courseId}` },
          { label: r.name },
        ]}
      />

      <header className="mb-8 grid justify-items-start gap-3">
        <TypeBadge type={r.type} />
        <h1 className="type-title max-w-[36ch]">{r.name}</h1>
      </header>

      {r.warning && (
        <div role="note" className="notice notice-warn mb-8 items-start">
          <Warning size={22} aria-hidden="true" className="mt-0.5 flex-none" />
          <div>
            <p className="font-semibold">Students have reported this resource</p>
            <p>{r.warning}</p>
          </div>
        </div>
      )}

      <ResourceWorkspace resourceId={r.id} title={r.name} files={r.files} fromSearch={src === 'search'}>
        <section aria-labelledby="details-heading">
          <h2 id="details-heading" className="type-eyebrow mb-3">About this resource</h2>
          <dl className="grid border-t-2 border-ink">
            {details.map(([label, value]) => (
              <div key={label} className="grid gap-0.5 border-b border-line-strong py-3 sm:grid-cols-[8rem_1fr] sm:gap-4 lg:grid-cols-1 lg:gap-0.5 xl:grid-cols-[8rem_1fr] xl:gap-4">
                <dt className="type-small text-ink-2">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </ResourceWorkspace>
    </div>
  );
}
