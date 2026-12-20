'use client';

import { useRef, useState } from 'react';
import { Plus } from '@/components/icons';
import { InlineEdit } from '@/components/admin/InlineEdit';
import { useAdminData } from '@/components/admin/useAdminData';
import { RowsSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { useToast } from '@/components/Toast';
import { Field } from '@/components/upload/Field';
import { ApiError, clientApi, errorMessage } from '@/lib/api';
import { plural } from '@/lib/format';
import type { AdminCollege } from '@/lib/types';

/** One form per college: the college is the context, so the only thing to enter is the name. */
function AddDepartment({ college, onAdded }: { college: AdminCollege; onAdded: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const tidy = name.trim().replace(/\s+/g, ' ');
    if (tidy.length < 3) {
      setError('Enter at least 3 characters.');
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await clientApi('/admin/departments', { method: 'POST', body: { collegeId: college.id, name: tidy } });
      setName('');
      toast.show(`${tidy} was added to ${college.name}.`);
      onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields.name ?? err.message) : errorMessage(err));
    } finally {
      setBusy(false);
      inputRef.current?.focus(); // ready for the next one, or to fix this one
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5">
      <Field id={`department-${college.slug}`} label={`Add a department to ${college.name}`} error={error ?? undefined}>
        {(p) => (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              {...p}
              ref={inputRef}
              className="input"
              value={name}
              maxLength={120}
              autoComplete="off"
              placeholder="Department name"
              onChange={(e) => { setName(e.target.value); setError(null); }}
            />
            <button type="submit" className="btn btn-secondary sm:flex-none" disabled={busy} aria-busy={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
              Add department
            </button>
          </div>
        )}
      </Field>
    </form>
  );
}

export default function DepartmentsPage() {
  const { data, error, loading, reload } = useAdminData<{ colleges: AdminCollege[] }>('/admin/colleges');

  return (
    <>
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Departments</h1>
        <p className="type-body text-ink-2">
          Add the departments that sit under each college, and correct a name that was spelt wrongly. Changes appear on the site straight away,
          and the address of a page does not change when a name does.
        </p>
      </header>

      {loading && !data ? <RowsSkeleton label="Loading colleges" rows={5} />
        : error || !data ? <ErrorState message={error?.message} onRetry={reload} />
        : data.colleges.length === 0 ? <EmptyState title="No colleges yet">Load the colleges first. The README explains how.</EmptyState>
        : (
          <ul className="grid gap-6">
            {data.colleges.map((college) => (
              <li key={college.id}>
                <section aria-labelledby={`college-${college.slug}`} className="card p-5 md:p-6">
                  <InlineEdit
                    idPrefix={`college-${college.slug}`}
                    subject={college.name}
                    fields={[{ key: 'name', label: 'College name', value: college.name, maxLength: 120 }]}
                    endpoint={`/admin/colleges/${college.id}`}
                    onSaved={reload}
                    saved={(v) => `The college is now called ${v.name}.`}
                    display={<h2 id={`college-${college.slug}`} className="type-h3 uppercase tracking-wide">{college.name}</h2>}
                    meta={<p className="type-small tabular text-ink-2">{plural(college.departments.length, 'department')}</p>}
                  />
                  {college.departments.length === 0 ? (
                    <p className="mt-3 text-ink-2">No departments yet. Add the first one below.</p>
                  ) : (
                    <ul className="mt-3 border-t-2 border-ink">
                      {college.departments.map((d) => (
                        <li key={d.id} className="border-b border-line-strong py-2">
                          <InlineEdit
                            idPrefix={`department-${d.id}`}
                            subject={d.name}
                            fields={[{ key: 'name', label: 'Department name', value: d.name, maxLength: 120 }]}
                            endpoint={`/admin/departments/${d.id}`}
                            onSaved={reload}
                            saved={(v) => `The department is now called ${v.name}.`}
                            display={<span className="font-medium">{d.name}</span>}
                            meta={<span className="type-small tabular text-ink-2">{plural(d.courseCount ?? 0, 'course')}</span>}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  <AddDepartment college={college} onAdded={reload} />
                </section>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
