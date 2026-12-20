import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { CourseResources } from '@/components/CourseResources';
import { getOrNotFound } from '@/lib/server';
import { RESOURCE_TYPES, type CourseDetail, type ResourceType } from '@/lib/types';

type Props = {
  params: Promise<{ college: string; department: string; level: string; courseId: string }>;
  searchParams: Promise<{ type?: string; page?: string }>;
};

async function load(p: Awaited<Props['params']>) {
  const { course } = await getOrNotFound<{ course: CourseDetail }>(`/courses/${encodeURIComponent(p.courseId)}`);
  const levelId = Number(p.level);
  const level = course.levels.find((l) => l.id === levelId);
  // The URL must describe the course's real place in the hierarchy.
  if (!level || course.collegeSlug !== p.college || course.departmentSlug !== p.department) notFound();
  return { course, level };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course } = await load(await params);
  return { title: `${course.code} ${course.title}` };
}

export default async function CoursePage({ params, searchParams }: Props) {
  const p = await params;
  const sp = await searchParams;
  const { course, level } = await load(p);
  const type = RESOURCE_TYPES.includes(sp.type as ResourceType) ? (sp.type as ResourceType) : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const base = `/browse/${p.college}/${p.department}/${p.level}/${p.courseId}`;

  return (
    <div className="page-container section">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Browse', href: '/browse' },
          { label: course.collegeName, href: `/browse/${course.collegeSlug}` },
          { label: course.departmentName, href: `/browse/${course.collegeSlug}/${course.departmentSlug}` },
          { label: level.name, href: `/browse/${course.collegeSlug}/${course.departmentSlug}/${level.id}` },
          { label: course.code },
        ]}
      />
      <header className="mb-8 grid gap-2">
        <p><span className="type-tag">{course.code}</span></p>
        <h1 className="type-h1">{course.title}</h1>
      </header>
      <CourseResources course={course} basePath={base} type={type} page={page} levelId={level.id} />
    </div>
  );
}
