import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { BrowseList } from '@/components/BrowseList';
import { EmptyState } from '@/components/States';
import { getOrNotFound } from '@/lib/server';
import { plural } from '@/lib/format';
import type { College } from '@/lib/types';

export const metadata: Metadata = { title: 'Browse colleges' };
// Live academic data: render per request so the frontend can build without the API running.
export const dynamic = 'force-dynamic';

export default async function BrowsePage() {
  const { colleges } = await getOrNotFound<{ colleges: College[] }>('/colleges'); // not cached: departments can be added at any time
  return (
    <div className="page-container section">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Browse' }]} />
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Browse by college</h1>
        <p className="type-body text-ink-2">Step 1 of 4. Choose the college that offers your course.</p>
      </header>
      {colleges.length === 0 ? (
        <EmptyState title="No colleges yet">The university&rsquo;s colleges have not been added. Check back soon.</EmptyState>
      ) : (
        <BrowseList
          items={colleges.map((c) => ({
            key: c.id,
            href: `/browse/${c.slug}`,
            title: c.name,
            detail: plural(c.departmentCount ?? 0, 'department'),
          }))}
        />
      )}
    </div>
  );
}
