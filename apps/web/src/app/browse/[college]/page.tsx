import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { BrowseList } from '@/components/BrowseList';
import { EmptyState } from '@/components/States';
import { getOrNotFound } from '@/lib/server';
import { plural } from '@/lib/format';
import type { College, Department } from '@/lib/types';

type Props = { params: Promise<{ college: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { college } = await params;
  const data = await getOrNotFound<{ college: College }>(`/colleges/${encodeURIComponent(college)}/departments`);
  return { title: data.college.name };
}

export default async function CollegePage({ params }: Props) {
  const { college: ref } = await params;
  const { college, departments } = await getOrNotFound<{ college: College; departments: Department[] }>(
    `/colleges/${encodeURIComponent(ref)}/departments`, // not cached: administrators add departments at any time
  );
  return (
    <div className="page-container section">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Browse', href: '/browse' }, { label: college.name }]} />
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">{college.name}</h1>
        <p className="type-body text-ink-2">Step 2 of 4. Choose your department.</p>
      </header>
      {departments.length === 0 ? (
        <EmptyState title="No departments yet">This college has no departments in the library yet.</EmptyState>
      ) : (
        <BrowseList
          items={departments.map((d) => ({
            key: d.id,
            href: `/browse/${college.slug}/${d.slug}`,
            title: d.name,
            detail: plural(d.courseCount ?? 0, 'course'),
          }))}
        />
      )}
    </div>
  );
}
