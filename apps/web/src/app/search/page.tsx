import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MagnifyingGlass } from '@/components/icons';
import { Pagination } from '@/components/Pagination';
import { ResourceList } from '@/components/ResourceList';
import { SearchForm } from '@/components/SearchForm';
import { EmptyState, ErrorState } from '@/components/States';
import { ApiError, serverGet } from '@/lib/api';
import { plural } from '@/lib/format';
import { RESOURCE_TYPES, RESOURCE_TYPE_PLURAL, type Paged, type ResourceSummary, type ResourceType } from '@/lib/types';

type Props = { searchParams: Promise<{ q?: string; type?: string; page?: string }> };

interface CourseHit { id: string; code: string; title: string; departmentName: string; resourceCount: number }

interface SearchResult extends Paged<ResourceSummary> {
  courses: CourseHit[];
  /** Filled only when nothing matched exactly: the nearest courses and resources, so a typo still leads somewhere. */
  suggestions: { courses: CourseHit[]; resources: ResourceSummary[] };
}

/** Courses as rows. A course with no resources yet is still listed, so it can be found and uploaded to. */
function CourseRows({ courses }: { courses: CourseHit[] }) {
  return (
    <ul className="index-list">
      {courses.map((c) => (
        <li key={c.id} className="index-row">
          <div className="grid gap-0.5">
            <Link href={`/courses/${c.id}`} className="row-link type-h3">
              <span className="type-tag me-3">{c.code}</span>{c.title}
            </Link>
            <p className="type-small text-ink-2">
              {c.departmentName} · {c.resourceCount === 0 ? 'No resources yet' : plural(c.resourceCount, 'resource')}
            </p>
          </div>
          <ArrowRight size={20} aria-hidden="true" className="row-arrow rtl:rotate-180" />
        </li>
      ))}
    </ul>
  );
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: q ? `Results for "${q.slice(0, 60)}"` : 'Search' };
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const type = RESOURCE_TYPES.includes(sp.type as ResourceType) ? (sp.type as ResourceType) : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);

  const hrefFor = (t?: ResourceType, p = 1) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (t) params.set('type', t);
    if (p > 1) params.set('page', String(p));
    return params.size ? `/search?${params}` : '/search';
  };

  let result: SearchResult | null = null;
  let failure: string | null = null;
  if (q || type) {
    const qs = new URLSearchParams({ page: String(page) });
    if (q) qs.set('q', q);
    if (type) qs.set('type', type);
    try {
      result = await serverGet<SearchResult>(`/search?${qs}`);
    } catch (err) {
      failure = err instanceof ApiError ? err.message : 'Search is unavailable right now.';
    }
  }

  // Nothing matched exactly, but something is close (a typo, a missing letter).
  const closest = result && result.items.length === 0 && result.courses.length === 0 ? result.suggestions : null;
  const hasClosest = !!closest && (closest.courses.length > 0 || closest.resources.length > 0);

  return (
    <div className="page-container section">
      <header className="mb-8 grid gap-6">
        <h1 className="type-h1">Search the library</h1>
        <div className="max-w-2xl"><SearchForm defaultValue={q} type={type} /></div>
        <nav aria-label="Filter by resource type">
          <ul className="flex flex-wrap gap-2">
            <li><Link href={hrefFor(undefined)} aria-current={!type ? 'true' : undefined} className="filter-link no-underline">All types</Link></li>
            {RESOURCE_TYPES.map((t) => (
              <li key={t}>
                <Link href={hrefFor(t)} aria-current={type === t ? 'true' : undefined} className="filter-link no-underline">
                  {RESOURCE_TYPE_PLURAL[t]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {failure ? (
        <ErrorState title="Search did not work" message={`${failure} Try again in a moment.`} />
      ) : !result ? (
        <EmptyState icon={<MagnifyingGlass size={32} />} title="Start with a course code or title">
          Try a code like &ldquo;CSC 101&rdquo;, a title like &ldquo;Data Structures&rdquo;, or a word from the resource name. You can add &ldquo;past question&rdquo; to narrow it down.
        </EmptyState>
      ) : (
        <div aria-live="polite">
          {result.courses.length > 0 && (
            <section aria-labelledby="courses-heading" className="mb-10">
              <h2 id="courses-heading" className="type-eyebrow mb-3">Matching courses</h2>
              <CourseRows courses={result.courses} />
            </section>
          )}

          {result.items.length === 0 ? (
            hasClosest && closest ? (
              // The answer comes first: the closest matches, then the ways out.
              <section aria-labelledby="closest-heading" className="grid gap-6">
                <div className="grid gap-2">
                  <h2 id="closest-heading" className="type-title">Nothing matches “{q}” exactly</h2>
                  <p className="text-ink-2">These are the closest matches. If none of them is right, check the spelling.</p>
                </div>
                {closest.courses.length > 0 && <CourseRows courses={closest.courses} />}
                {closest.resources.length > 0 && <ResourceList items={closest.resources} fromSearch />}
                <div className="flex flex-wrap gap-3">
                  <Link href="/browse" className="btn btn-secondary no-underline">Browse by college</Link>
                  <Link href="/upload" className="btn btn-primary no-underline">Upload a resource</Link>
                </div>
              </section>
            ) : (
              <EmptyState
                title={q ? `No resources found for “${q}”` : `No ${type ? RESOURCE_TYPE_PLURAL[type].toLowerCase() : 'resources'} yet`}
                action={
                  <>
                    {type && q && <Link href={hrefFor(undefined)} className="btn btn-secondary no-underline">Search all types</Link>}
                    <Link href="/browse" className="btn btn-secondary no-underline">Browse by college</Link>
                    <Link href="/upload" className="btn btn-primary no-underline">Upload a resource</Link>
                  </>
                }
              >
                Check the spelling, try the course code on its own, or remove a word. If the resource is missing, you can add it.
              </EmptyState>
            )
          ) : (
            <section aria-labelledby="results-heading">
              <h2 id="results-heading" className="type-eyebrow mb-3 tabular">
                {plural(result.total, 'resource')}{q ? ` for “${q}”` : ''}{type ? ` in ${RESOURCE_TYPE_PLURAL[type].toLowerCase()}` : ''}
              </h2>
              <ResourceList items={result.items} fromSearch />
              <Pagination page={result.page} pageSize={result.pageSize} total={result.total} hrefFor={(p) => hrefFor(type, p)} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
