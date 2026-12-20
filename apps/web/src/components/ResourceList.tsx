import Link from 'next/link';
import { ArrowRight, Flag } from '@/components/icons';
import type { ResourceSummary } from '@/lib/types';
import { formatDate } from '@/lib/format';
import { TypeBadge } from './TypeBadge';

/** Resource results with the metadata students use to pick the right document. */
export function ResourceList({
  items,
  fromSearch = false,
  showCourse = true,
}: {
  items: ResourceSummary[];
  fromSearch?: boolean;
  showCourse?: boolean;
}) {
  return (
    <ul className="index-list">
      {items.map((r) => (
        <li key={r.id} className="index-row">
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <TypeBadge type={r.type} />
              {r.status === 'flagged' && (
                <span className="chip chip-warn"><Flag size={14} aria-hidden="true" />Reported by students</span>
              )}
            </div>
            <Link href={`/resources/${r.id}${fromSearch ? '?src=search' : ''}`} className="row-link type-h3">
              {r.name}
            </Link>
            <p className="type-small text-ink-2">
              {showCourse && (
                <>
                  <span className="type-tag me-1">{r.courseCode}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                  {r.courseTitle}
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                </>
              )}
              {r.levelName}
              {r.academicYear && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                  <span className="tabular">{r.academicYear}</span>
                </>
              )}
            </p>
            <p className="type-small text-subtle">
              Shared by {r.contributorName} on {formatDate(r.createdAt)}
              {r.fileCount > 1 && <> · {r.fileCount} pages</>}
            </p>
          </div>
          <ArrowRight size={20} aria-hidden="true" className="row-arrow rtl:rotate-180" />
        </li>
      ))}
    </ul>
  );
}
