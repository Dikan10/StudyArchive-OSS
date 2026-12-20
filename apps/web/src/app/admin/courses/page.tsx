'use client';

import { useState } from 'react';
import { InlineEdit } from '@/components/admin/InlineEdit';
import { useAdminData } from '@/components/admin/useAdminData';
import { RowsSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { Field } from '@/components/upload/Field';
import { plural } from '@/lib/format';
import type { AdminCollege, AdminCourse } from '@/lib/types';

/** The courses of one department. It is remounted for each department, so a new choice starts from the loading state. */
function DepartmentCourses({ departmentId }: { departmentId: string }) {
  const { data, error, loading, reload } = useAdminData<{ courses: AdminCourse[] }>(`/admin/courses?departmentId=${departmentId}`);

  if (loading && !data) return <RowsSkeleton label="Loading courses" rows={4} />;
  if (error || !data) return <ErrorState message={error?.message} onRetry={reload} />;
  if (data.courses.length === 0) {
    return <EmptyState title="No courses yet">A course appears here as soon as the first resource for it is uploaded.</EmptyState>;
  }
  return (
    <ul className="border-t-2 border-ink">
      {data.courses.map((c) => (
        <li key={c.id} className="border-b border-line-strong py-3">
          <InlineEdit
            idPrefix={`course-${c.id}`}
            subject={c.code}
            verb="Edit"
            fields={[
              { key: 'code', label: 'Course code', value: c.code, maxLength: 40, hint: 'For example CSC 101.' },
              { key: 'title', label: 'Course title', value: c.title, maxLength: 200 },
            ]}
            endpoint={`/admin/courses/${c.id}`}
            onSaved={reload}
            saved={(v) => `${v.code} · ${v.title} was saved.`}
            display={
              <div className="grid gap-1">
                <p>
                  <span className="type-tag me-2">{c.code}</span>
                  <span className="font-medium">{c.title}</span>
                </p>
                <p className="type-small text-ink-2">
                  {c.levels.length > 0 ? c.levels.join(', ') : 'No level'} · {plural(c.resourceCount, 'resource')}
                  {!c.isActive && ' · switched off'}
                </p>
              </div>
            }
          />
        </li>
      ))}
    </ul>
  );
}

export default function CoursesPage() {
  const colleges = useAdminData<{ colleges: AdminCollege[] }>('/admin/colleges');
  const [collegeId, setCollegeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const college = colleges.data?.colleges.find((c) => c.id === collegeId);

  return (
    <>
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Courses</h1>
        <p className="type-body text-ink-2">
          A course is created when the first resource for it is uploaded. Correct a code or a title here; the change shows on the site straight away.
        </p>
      </header>

      {colleges.loading && !colleges.data ? <RowsSkeleton label="Loading colleges" rows={3} />
        : colleges.error || !colleges.data ? <ErrorState message={colleges.error?.message} onRetry={colleges.reload} />
        : (
          <div className="grid max-w-xl gap-5">
            <Field id="courses-college" label="College">
              {(p) => (
                <select {...p} className="select" value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setDepartmentId(''); }}>
                  <option value="">Choose a college</option>
                  {colleges.data!.colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </Field>
            <Field
              id="courses-department"
              label="Department"
              hint={!collegeId ? 'Choose a college first.' : college && college.departments.length === 0 ? 'This college has no departments yet.' : undefined}
            >
              {(p) => (
                <select {...p} className="select" value={departmentId} disabled={!college || college.departments.length === 0} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">Choose a department</option>
                  {college?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
            </Field>
          </div>
        )}

      {departmentId && (
        <section aria-label="Courses in this department" className="mt-10">
          <DepartmentCourses key={departmentId} departmentId={departmentId} />
        </section>
      )}
    </>
  );
}
