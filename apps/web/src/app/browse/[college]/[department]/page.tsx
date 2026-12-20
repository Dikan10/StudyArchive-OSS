import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { BrowseList } from '@/components/BrowseList';
import { EmptyState } from '@/components/States';
import { getOrNotFound } from '@/lib/server';
import { plural } from '@/lib/format';
import type { College, Department, Level } from '@/lib/types';

type Props = { params: Promise<{ college: string; department: string }> };

const load = (college: string, department: string) =>
  getOrNotFound<{ college: College; department: Department; levels: Level[] }>(
    `/colleges/${encodeURIComponent(college)}/departments/${encodeURIComponent(department)}`,
  );

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { college, department } = await params;
  return { title: (await load(college, department)).department.name };
}

export default async function DepartmentPage({ params }: Props) {
  const { college: c, department: d } = await params;
  const { college, department, levels } = await load(c, d);
  return (
    <div className="page-container section">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Browse', href: '/browse' },
          { label: college.name, href: `/browse/${college.slug}` },
          { label: department.name },
        ]}
      />
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">{department.name}</h1>
        <p className="type-body text-ink-2">Step 3 of 4. Choose your level.</p>
      </header>
      {levels.length === 0 ? (
        <EmptyState
          title="Nothing here yet"
          action={<Link href="/upload" className="btn btn-primary no-underline">Upload a resource</Link>}
        >
          No resources have been uploaded for this department. A course appears here as soon as someone uploads a resource for it.
        </EmptyState>
      ) : (
        <BrowseList
          items={levels.map((l) => ({
            key: String(l.id),
            href: `/browse/${college.slug}/${department.slug}/${l.id}`,
            title: l.name,
            detail: plural(l.courseCount ?? 0, 'course'),
          }))}
        />
      )}
    </div>
  );
}
