import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowRight, Exam, BookOpenText, Notebook, UploadSimple } from '@/components/icons';
import { RollingPhrase } from '@/components/RollingPhrase';
import { SearchForm } from '@/components/SearchForm';
import { RowsSkeleton } from '@/components/Skeletons';
import { EmptyState } from '@/components/States';
import { TornBand } from '@/components/TornBand';
import { serverGet, ApiError } from '@/lib/api';
import type { College } from '@/lib/types';
import { plural } from '@/lib/format';
import { RESOURCE_TYPE_PLURAL } from '@/lib/types';

// Lists live colleges: render per request so the frontend can build without the API running.
export const dynamic = 'force-dynamic';

const hierarchy = [
  { step: 'College', note: 'Choose the college that offers your course.' },
  { step: 'Department', note: 'Choose your department.' },
  { step: 'Level', note: 'Choose your level.' },
  { step: 'Course', note: 'Choose your course.' },
  { step: 'Resource', note: 'Preview it, download it, or report a problem with it.' },
] as const;

async function Colleges() {
  let colleges: College[];
  try {
    // Not cached: an administrator can add departments at any time, and the counts here must be current.
    ({ colleges } = await serverGet<{ colleges: College[] }>('/colleges'));
  } catch (err) {
    return (
      <p role="alert" className="notice notice-danger">
        {err instanceof ApiError ? err.message : 'We could not load the colleges.'} Refresh the page to try again.
      </p>
    );
  }
  if (colleges.length === 0) {
    return (
      <EmptyState title="No colleges yet">
        The university&rsquo;s colleges have not been added. Check back soon.
      </EmptyState>
    );
  }
  return (
    <ul className="index-list">
      {colleges.map((c) => (
        <li key={c.id} className="index-row">
          <div>
            <Link href={`/browse/${c.slug}`} className="row-link type-h3">{c.name}</Link>
            <p className="type-small text-ink-2">{plural(c.departmentCount ?? 0, 'department')}</p>
          </div>
          <ArrowRight size={20} aria-hidden="true" className="row-arrow rtl:rotate-180" />
        </li>
      ))}
    </ul>
  );
}

export default function HomePage() {
  const types = [
    { type: 'past_question', icon: Exam },
    { type: 'textbook', icon: BookOpenText },
    { type: 'lecture_note', icon: Notebook },
  ] as const;

  return (
    <>
      <section className="band stencil-band" aria-labelledby="hero-heading">
        <div className="page-container">
          {/* The rolling line is decoration; the heading itself always carries the full sentence. */}
          <h1 id="hero-heading" className="type-display">
            <span className="visually-hidden">Find the past questions, textbooks and lecture notes for your course.</span>
            <span aria-hidden="true">
              Find your course&rsquo;s<br />
              <RollingPhrase phrases={['Past questions', 'Textbooks', 'Lecture notes']} />
            </span>
          </h1>
        </div>
      </section>

      <div className="page-container pb-2 pt-6 text-center sm:pt-10 md:pt-14">
        <div className="reveal mx-auto max-w-xl">
          <SearchForm id="home-search" centered />
        </div>
        <ul className="reveal mt-6 flex flex-wrap justify-center gap-2" aria-label="Search by resource type" style={{ '--i': 1 } as React.CSSProperties}>
          {types.map(({ type, icon: Icon }) => (
            <li key={type}>
              <Link href={`/search?type=${type}`} className="filter-link gap-2 no-underline">
                <Icon size={18} aria-hidden="true" />
                {RESOURCE_TYPE_PLURAL[type]}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <TornBand />

      <section aria-labelledby="colleges-heading" className="page-container section">
        <h2 id="colleges-heading" className="type-h2 mb-8">Browse by college</h2>
        <Suspense fallback={<RowsSkeleton rows={4} label="Loading colleges" />}>
          <Colleges />
        </Suspense>
      </section>

      <section aria-labelledby="how-heading" className="page-container section">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="grid content-start justify-items-start gap-5">
            <h2 id="how-heading" className="type-h2">How the library is organised</h2>
            <Link href="/browse" className="btn btn-secondary no-underline">
              Start browsing<ArrowRight size={18} aria-hidden="true" className="rtl:rotate-180" />
            </Link>
          </div>
          <ol role="list" className="grid border-t-2 border-ink">
            {hierarchy.map(({ step, note }, i) => (
              <li key={step} className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-4 border-b border-line-strong py-4 sm:grid-cols-[6rem_minmax(0,1fr)]">
                <span aria-hidden="true" className="type-numeral text-center text-[clamp(3rem,2rem+4vw,4.75rem)]">{i + 1}</span>
                <div>
                  <p className="type-h3 uppercase tracking-wide">{step}</p>
                  <p className="type-small text-ink-2">{note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="share-heading" className="page-container section">
        <div className="card grid items-center gap-6 p-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-12 md:p-10">
          <div className="grid gap-3">
            <h2 id="share-heading" className="type-h2">Have materials to share?</h2>
            <p className="type-body text-ink-2">
              Upload a PDF, a Word or PowerPoint file, or several photos of the same document, and it is available to students straight away.
              You only need to give your name, which is shown with the resource and is not verified.
            </p>
          </div>
          <Link href="/upload" className="btn btn-primary no-underline">
            <UploadSimple size={20} aria-hidden="true" />Upload a resource
          </Link>
        </div>
      </section>
    </>
  );
}
