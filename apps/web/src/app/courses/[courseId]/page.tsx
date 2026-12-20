import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { CourseResources } from '@/components/CourseResources';
import { getOrNotFound } from '@/lib/server';
import { RESOURCE_TYPES, type CourseDetail, type ResourceType } from '@/lib/types';

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
};

const load = (courseId: string) => getOrNotFound<{ course: CourseDetail }>(`/courses/${encodeURIComponent(courseId)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course } = await load((await params).courseId);
  return { title: `${course.code} ${course.title}` };
}

export default async function CourseByIdPage({ params, searchParams }: Props) {
  const { courseId } = await params;
  const sp = await searchParams;
  const { course } = await load(courseId);
  const type = RESOURCE_TYPES.includes(sp.type as ResourceType) ? (sp.type as ResourceType) : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const first = course.levels[0];

  return (
    <div className="page-container section">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: course.collegeName, href: `/browse/${course.collegeSlug}` },
          { label: course.departmentName, href: `/browse/${course.collegeSlug}/${course.departmentSlug}` },
          { label: course.code },
        ]}
      />
      <header className="mb-8 grid gap-2">
        <p><span className="type-tag">{course.code}</span></p>
        <h1 className="type-h1">{course.title}</h1>
        <p className="text-ink-2">{course.departmentName}, {course.collegeName}</p>
      </header>
      <CourseResources course={course} basePath={`/courses/${course.id}`} type={type} page={page} levelId={first?.id} />
    </div>
  );
}
