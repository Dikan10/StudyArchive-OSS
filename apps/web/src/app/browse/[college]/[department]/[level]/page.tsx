import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { BrowseList } from '@/components/BrowseList';
import { EmptyState } from '@/components/States';
import { getOrNotFound } from '@/lib/server';
import { plural } from '@/lib/format';
import type { College, CourseListItem, Department, Level } from '@/lib/types';

type Props = { params: Promise<{ college: string; department: string; level: string }> };

async function load({ college, department, level }: { college: string; department: string; level: string }) {
  const levelId = Number(level);
  if (!Number.isInteger(levelId)) notFound();
  const ctx = await getOrNotFound<{ college: College; department: Department; levels: Level[] }>(
    `/colleges/${encodeURIComponent(college)}/departments/${encodeURIComponent(department)}`,
  );
  const current = ctx.levels.find((l) => l.id === levelId);
  if (!current) notFound();
  const { courses } = await getOrNotFound<{ courses: CourseListItem[] }>(
    `/courses?departmentId=${ctx.department.id}&levelId=${levelId}`, // not cached: an upload can add a course at any time
  );
  return { ...ctx, level: current, courses };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load(await params);
  return { title: `${data.department.name}, ${data.level.name}` };
}

export default async function LevelPage({ params }: Props) {
  const { college, department, level, courses } = await load(await params);
  return (
    <div className="page-container section">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Browse', href: '/browse' },
          { label: college.name, href: `/browse/${college.slug}` },
          { label: department.name, href: `/browse/${college.slug}/${department.slug}` },
          { label: level.name },
        ]}
      />
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">{department.name}, {level.name}</h1>
        <p className="type-body text-ink-2">Step 4 of 4. Choose your course.</p>
      </header>
      {courses.length === 0 ? (
        <EmptyState title="No courses at this level yet">There are no courses listed for {level.name} in this department.</EmptyState>
      ) : (
        <BrowseList
          items={courses.map((c) => ({
            key: c.id,
            href: `/browse/${college.slug}/${department.slug}/${level.id}/${c.id}`,
            code: c.code,
            title: c.title,
            detail: c.resourceCount === 0 ? 'No resources yet' : plural(c.resourceCount, 'resource'),
          }))}
        />
      )}
    </div>
  );
}
