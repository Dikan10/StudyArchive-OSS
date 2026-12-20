import Link from 'next/link';
import { UploadSimple } from '@/components/icons';
import { getOrNotFound } from '@/lib/server';
import { RESOURCE_TYPES, RESOURCE_TYPE_LABEL, RESOURCE_TYPE_PLURAL, type CourseDetail, type Paged, type ResourceSummary, type ResourceType } from '@/lib/types';
import { Pagination } from './Pagination';
import { ResourceList } from './ResourceList';
import { EmptyState } from './States';

/** The resources for one course with a type filter, shared by the browse and direct course routes. */
export async function CourseResources({
  course,
  basePath,
  type,
  page,
  levelId,
}: {
  course: CourseDetail;
  basePath: string;
  type?: ResourceType;
  page: number;
  levelId?: number;
}) {
  const qs = new URLSearchParams({ courseId: course.id, page: String(page), pageSize: '20' });
  if (type) qs.set('type', type);
  const data = await getOrNotFound<Paged<ResourceSummary>>(`/resources?${qs}`);

  const hrefFor = (t?: ResourceType, p = 1) => {
    const q = new URLSearchParams();
    if (t) q.set('type', t);
    if (p > 1) q.set('page', String(p));
    return q.size ? `${basePath}?${q}` : basePath;
  };

  const uploadHref = `/upload?courseId=${course.id}${levelId ? `&levelId=${levelId}` : ''}${type ? `&type=${type}` : ''}`;

  return (
    <>
      <nav aria-label="Filter by resource type" className="mb-6">
        <ul className="flex flex-wrap gap-2">
          <li><Link href={hrefFor()} aria-current={!type ? 'true' : undefined} className="filter-link no-underline">All</Link></li>
          {RESOURCE_TYPES.map((t) => (
            <li key={t}>
              <Link href={hrefFor(t)} aria-current={type === t ? 'true' : undefined} className="filter-link no-underline">
                {RESOURCE_TYPE_PLURAL[t]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {data.items.length === 0 ? (
        <EmptyState
          title={type ? `No ${RESOURCE_TYPE_PLURAL[type].toLowerCase()} for ${course.code} yet` : `No resources for ${course.code} yet`}
          action={
            <Link href={uploadHref} className="btn btn-primary no-underline">
              <UploadSimple size={20} aria-hidden="true" />Upload a resource
            </Link>
          }
        >
          {type
            ? `Nobody has shared a ${RESOURCE_TYPE_LABEL[type].toLowerCase()} for this course. Try another type, or be the first to add one.`
            : 'Nobody has shared a document for this course. Be the first to add a past question, textbook or lecture note.'}
        </EmptyState>
      ) : (
        <>
          <p className="type-small mb-3 text-ink-2 tabular" aria-live="polite">{data.total} {data.total === 1 ? 'resource' : 'resources'}</p>
          <ResourceList items={data.items} showCourse={false} />
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(p) => hrefFor(type, p)} />
        </>
      )}
    </>
  );
}
