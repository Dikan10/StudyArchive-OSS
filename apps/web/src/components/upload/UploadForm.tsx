'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, Copy, UploadSimple, WarningCircle } from '@/components/icons';
import { clientApi } from '@/lib/api';
import { academicYearOptions } from '@/lib/format';
import {
  RESOURCE_TYPES,
  RESOURCE_TYPE_LABEL,
  type College,
  type CourseDetail,
  type CourseListItem,
  type Department,
  type Level,
  type ResourceType,
  type UploadLimits,
} from '@/lib/types';
import { clearStoredDraft, draftHasContent, readDraft, saveDraft } from './draft';
import { Field } from './Field';
import { FilePicker, type PickedFile } from './FilePicker';
import { useUploader } from './useUploader';

interface Initial { courseId?: string; levelId?: number; type?: ResourceType }

type Errors = Record<string, string>;
// Chosen in the course list when the student's course is not in it yet; the upload then creates the course.
const NEW_COURSE = '__new';

const FIELD_ORDER = ['resourceType', 'resourceName', 'academicYear', 'collegeId', 'departmentId', 'levelId', 'courseId', 'courseCode', 'courseTitle', 'files', 'contributorName'];
const FIELD_IDS: Record<string, string> = {
  resourceType: 'f-type', resourceName: 'f-name', academicYear: 'f-year', collegeId: 'f-college',
  departmentId: 'f-department', levelId: 'f-level', courseId: 'f-course', courseCode: 'f-course-code', courseTitle: 'f-course-title',
  files: 'f-files', contributorName: 'f-contributor',
};
const FIELD_LABELS: Record<string, string> = {
  resourceType: 'Resource type', resourceName: 'Resource name', academicYear: 'Academic year', collegeId: 'College',
  departmentId: 'Department', levelId: 'Level', courseId: 'Course', courseCode: 'Course code', courseTitle: 'Course title',
  files: 'Files', contributorName: 'Your name',
};

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`sec-${n}`} className="grid gap-5 border-t-2 border-ink pt-6 md:grid-cols-[13rem_1fr] md:gap-10">
      <h2 id={`sec-${n}`} className="type-h2 flex items-center gap-4 text-[1.375rem] md:block md:text-[1.5rem]">
        <span aria-hidden="true" className="type-numeral text-[2.5rem] md:mb-2 md:block md:text-[3.5rem]">{n}</span>{title}
      </h2>
      <div className="grid max-w-xl gap-5">{children}</div>
    </section>
  );
}

export function UploadForm({ initial }: { initial: Initial }) {
  const years = useMemo(() => academicYearOptions(), []);
  const uploader = useUploader();

  const [limits, setLimits] = useState<UploadLimits | null>(null);
  const [colleges, setColleges] = useState<College[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [levels, setLevels] = useState<Level[]>([]); // every level, because the first upload for a course creates the course
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [resourceType, setResourceType] = useState<ResourceType | ''>(initial.type ?? '');
  const [resourceName, setResourceName] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [contributorName, setContributorName] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [attempted, setAttempted] = useState(false); // a submit was tried, so the summary of problems may show
  const [touched, setTouched] = useState<Record<string, boolean>>({}); // fields the person has typed in
  const [restored, setRestored] = useState(false); // a draft from an earlier visit was put back
  const draftReady = useRef(false); // saving starts once the draft has been read, so a blank form never wipes it

  const resultRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const busy = ['preparing', 'uploading', 'checking'].includes(uploader.phase);

  // Merge server-side field errors (backend validation is authoritative).
  const adding = courseId === NEW_COURSE;
  const serverErrors = useMemo(() => {
    const out: Errors = {};
    for (const [key, msg] of Object.entries(uploader.fieldErrors)) {
      // The code and the title have their own boxes only while the student adds a course; otherwise the course list shows the error.
      const field = key.startsWith('files') ? 'files' : (key === 'courseCode' || key === 'courseTitle') && !adding ? 'courseId' : key;
      out[field] = out[field] ? `${out[field]} ${msg}` : msg;
    }
    return out;
  }, [uploader.fieldErrors, adding]);
  const shown: Errors = { ...serverErrors, ...errors };

  // Load limits, colleges and levels once; prefill from a course link when present.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [lim, col, lv] = await Promise.all([
          clientApi<UploadLimits>('/uploads/limits'),
          clientApi<{ colleges: College[] }>('/colleges'),
          clientApi<{ levels: Level[] }>('/levels'),
        ]);
        if (!alive) return;
        setLimits(lim);
        setColleges(col.colleges);
        setLevels(lv.levels);
        if (initial.courseId) {
          const { course } = await clientApi<{ course: CourseDetail }>(`/courses/${initial.courseId}`);
          if (!alive) return;
          const deps = await clientApi<{ departments: Department[] }>(`/colleges/${course.collegeId}/departments`);
          const chosenLevel = course.levels.find((l) => l.id === initial.levelId) ?? course.levels[0];
          const list = chosenLevel
            ? await clientApi<{ courses: CourseListItem[] }>(`/courses?departmentId=${course.departmentId}&levelId=${chosenLevel.id}`)
            : { courses: [] };
          if (!alive) return;
          setDepartments(deps.departments);
          setCourses(list.courses);
          setCollegeId(course.collegeId);
          setDepartmentId(course.departmentId);
          if (chosenLevel) setLevelId(String(chosenLevel.id));
          setCourseId(course.id);
          // Arriving from a course page: only the person's own name is worth bringing back.
          const name = readDraft()?.contributorName;
          if (name) setContributorName(name);
        } else {
          const draft = readDraft();
          if (draft && draftHasContent(draft)) {
            setResourceType(initial.type ?? draft.resourceType);
            setResourceName(draft.resourceName);
            setAcademicYear(draft.academicYear);
            setContributorName(draft.contributorName);
            setCourseCode(draft.courseCode);
            setCourseTitle(draft.courseTitle);
            // Put the college, department, level and course back one step at a time, each only if it still exists.
            if (col.colleges.some((c) => c.id === draft.collegeId)) {
              const deps = await clientApi<{ departments: Department[] }>(`/colleges/${draft.collegeId}/departments`);
              if (!alive) return;
              setDepartments(deps.departments);
              setCollegeId(draft.collegeId);
              if (deps.departments.some((d) => d.id === draft.departmentId)) {
                setDepartmentId(draft.departmentId);
                if (lv.levels.some((l) => String(l.id) === draft.levelId)) {
                  const list = await clientApi<{ courses: CourseListItem[] }>(`/courses?departmentId=${draft.departmentId}&levelId=${draft.levelId}`);
                  if (!alive) return;
                  setLevelId(draft.levelId);
                  setCourses(list.courses);
                  if (list.courses.length === 0 || draft.courseId === NEW_COURSE) setCourseId(NEW_COURSE);
                  else if (list.courses.some((c) => c.id === draft.courseId)) setCourseId(draft.courseId);
                }
              }
            }
            setRestored(true);
          }
        }
        draftReady.current = true;
      } catch {
        if (alive) setLoadError('We could not load the course list. Check your connection and reload the page.');
      }
    })();
    return () => { alive = false; };
  }, [initial.courseId, initial.levelId]);

  const clear = (...keys: string[]) => {
    setErrors((e) => { const n = { ...e }; keys.forEach((k) => delete n[k]); return n; });
    uploader.setFieldErrors((e) => { const n = { ...e }; Object.keys(n).forEach((k) => { if (keys.some((x) => k === x || k.startsWith(`${x}.`))) delete n[k]; }); return n; });
  };

  // Keep what has been typed, a moment after the last change. Files cannot be kept.
  useEffect(() => {
    if (!draftReady.current) return;
    const timer = window.setTimeout(
      () => saveDraft({ resourceType, resourceName, academicYear, collegeId, departmentId, levelId, courseId, courseCode, courseTitle, contributorName }),
      400,
    );
    return () => window.clearTimeout(timer);
  }, [resourceType, resourceName, academicYear, collegeId, departmentId, levelId, courseId, courseCode, courseTitle, contributorName]);

  // A published resource must not come back as a draft the next time the page opens.
  useEffect(() => {
    if (uploader.phase === 'done' && uploader.outcome?.kind === 'success') { setResourceName(''); setAcademicYear(''); }
  }, [uploader.phase, uploader.outcome]);

  /** Marks a field as used, so leaving it blank later is worth a message. */
  const touch = (key: string) => setTouched((t) => (t[key] ? t : { ...t, [key]: true }));

  /** Checks one field as the person leaves it. A field they never used says nothing: tabbing past a blank box is not an error. */
  function checkField(key: string) {
    if (!touched[key] && !attempted) return;
    const found = validate();
    setErrors((e) => { const n = { ...e }; if (found[key]) n[key] = found[key]!; else delete n[key]; return n; });
  }

  function discardDraft() {
    clearStoredDraft();
    setRestored(false); setAttempted(false); setTouched({}); setErrors({});
    setResourceType(''); setResourceName(''); setAcademicYear('');
    setCollegeId(''); setDepartmentId(''); setLevelId(''); setCourseId('');
    setDepartments([]); setCourses([]);
    setCourseCode(''); setCourseTitle(''); setContributorName('');
    setFiles([]);
    uploader.reset();
  }

  async function onCollege(id: string) {
    setCollegeId(id); setDepartmentId(''); setLevelId(''); setCourseId('');
    setDepartments([]); setCourses([]);
    clear('collegeId', 'departmentId', 'levelId', 'courseId', 'courseCode', 'courseTitle');
    if (!id) return;
    try { setDepartments((await clientApi<{ departments: Department[] }>(`/colleges/${id}/departments`)).departments); }
    catch { setLoadError('We could not load departments. Check your connection and try again.'); }
  }
  function onDepartment(id: string) {
    setDepartmentId(id); setLevelId(''); setCourseId(''); setCourses([]);
    clear('departmentId', 'levelId', 'courseId', 'courseCode', 'courseTitle');
  }
  async function onLevel(id: string) {
    setLevelId(id); setCourseId(''); setCourses([]);
    clear('levelId', 'courseId', 'courseCode', 'courseTitle');
    if (!id) return;
    try {
      const { courses: list } = await clientApi<{ courses: CourseListItem[] }>(`/courses?departmentId=${departmentId}&levelId=${id}`);
      setCourses(list);
      // Nothing is listed at this level yet: the student adds the course, and the upload creates it.
      if (list.length === 0) setCourseId(NEW_COURSE);
    } catch { setLoadError('We could not load courses. Check your connection and try again.'); }
  }

  const course = adding ? undefined : courses.find((c) => c.id === courseId);

  function validate(): Errors {
    const e: Errors = {};
    if (!resourceType) e.resourceType = 'Choose a resource type.';
    if (resourceName.trim().length < 3) e.resourceName = 'Enter a resource name (at least 3 characters).';
    if (resourceType === 'past_question' && !academicYear) e.academicYear = 'Choose the academic year for this past question.';
    if (!collegeId) e.collegeId = 'Choose a college.';
    if (collegeId && !departmentId) e.departmentId = 'Choose a department.';
    if (departmentId && !levelId) e.levelId = 'Choose a level.';
    if (levelId && !courseId) e.courseId = 'Choose a course, or choose "My course is not listed".';
    if (adding) {
      if (!/[A-Za-z]/.test(courseCode) || !/\d/.test(courseCode)) e.courseCode = 'Enter the course code, for example CSC 101.';
      if (courseTitle.trim().length < 3) e.courseTitle = 'Enter the course title (at least 3 characters).';
    }
    if (files.length === 0) e.files = 'Choose a PDF, Word or PowerPoint file, or at least one image.';
    if (contributorName.trim().length < 2) e.contributorName = 'Enter your name (at least 2 characters).';
    return e;
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setAttempted(true);
    const found = validate();
    setErrors(found);
    uploader.setFieldErrors({});
    const first = FIELD_ORDER.find((k) => found[k]);
    if (first) {
      requestAnimationFrame(() => {
        summaryRef.current?.scrollIntoView({ block: 'nearest' });
        document.getElementById(FIELD_IDS[first]!)?.focus();
      });
      return;
    }
    await uploader.start({
      contributorName: contributorName.trim(),
      resourceType: resourceType as ResourceType,
      resourceName: resourceName.trim(),
      collegeId, departmentId, levelId: Number(levelId),
      courseId: adding ? null : courseId,
      courseCode: adding ? courseCode.trim() : course!.code,
      courseTitle: adding ? courseTitle.trim() : course!.title,
      academicYear: resourceType === 'past_question' ? academicYear : null,
      files: files.map((f) => f.file),
    });
  }

  // Move focus to the result so screen reader and keyboard users land on the outcome.
  useEffect(() => {
    if (uploader.phase === 'done' || uploader.phase === 'failed') resultRef.current?.focus();
  }, [uploader.phase]);

  // When the form comes back because the server refused something, send focus to the first field to fix.
  // Only on the change back to 'idle', so it can never pull focus away from someone who is typing.
  const previousPhase = useRef(uploader.phase);
  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = uploader.phase;
    if (uploader.phase !== 'idle' || was === 'idle') return;
    const first = FIELD_ORDER.find((k) => serverErrors[k]);
    if (first) document.getElementById(FIELD_IDS[first]!)?.focus();
  }, [uploader.phase, serverErrors]);

  function startOver() {
    setResourceName(''); setAcademicYear(''); setFiles([]); setErrors({});
    setAttempted(false); setTouched({}); setRestored(false);
    uploader.reset();
    window.scrollTo({ top: 0 });
  }

  /* ----------------------------- Outcome panels ----------------------------- */
  if (uploader.phase === 'done' && uploader.outcome?.kind === 'success') {
    return (
      <div ref={resultRef} tabIndex={-1} role="status" className="grid max-w-xl gap-5 outline-none">
        <CheckCircle size={40} weight="fill" aria-hidden="true" className="text-ink" />
        <h2 className="type-h1">Your resource is published</h2>
        <p className="type-body text-ink-2">Students can find it now. Thank you for sharing.</p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/resources/${uploader.outcome.resourceId}`} className="btn btn-primary no-underline">View resource</Link>
          <button type="button" className="btn btn-secondary" onClick={startOver}>Upload another</button>
        </div>
      </div>
    );
  }

  if (uploader.phase === 'failed' && uploader.outcome && uploader.outcome.kind !== 'success') {
    const o = uploader.outcome;
    return (
      <div ref={resultRef} tabIndex={-1} role="alert" className="grid max-w-xl gap-5 outline-none">
        {o.kind === 'duplicate' ? <Copy size={40} aria-hidden="true" className="text-ink-2" /> : <WarningCircle size={40} aria-hidden="true" className="text-danger-ink" />}
        <h2 className="type-h1">{o.kind === 'duplicate' ? 'This is already in the library' : o.title}</h2>
        <p className="type-body text-ink-2">
          {o.kind === 'duplicate' ? `${o.message} It was not added again.` : o.message}
        </p>
        <div className="flex flex-wrap gap-3">
          {o.kind === 'duplicate' && o.existing && (
            <Link href={`/resources/${o.existing.id}`} className="btn btn-primary no-underline">View &ldquo;{o.existing.name}&rdquo;</Link>
          )}
          <button type="button" className={`btn ${o.kind === 'duplicate' && o.existing ? 'btn-secondary' : 'btn-primary'}`} onClick={uploader.backToForm}>
            {o.kind === 'duplicate' ? 'Choose different files' : 'Back to the form'}
          </button>
        </div>
      </div>
    );
  }

  /* --------------------------------- Form --------------------------------- */
  // The summary at the top appears once a submit was tried; before that each field speaks for itself as it is left.
  const errorKeys = attempted ? FIELD_ORDER.filter((k) => shown[k]) : [];
  const statusText =
    uploader.phase === 'preparing' ? 'Preparing your upload…'
    : uploader.phase === 'uploading' ? `Uploading ${files.length === 1 ? 'your file' : `${files.length} files`}… ${Math.round(uploader.progress * 100)}%`
    : uploader.phase === 'checking' ? 'Checking your files and publishing…'
    : '';

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10" aria-describedby={busy ? 'upload-status' : undefined}>
      {loadError && <p role="alert" className="notice notice-danger"><WarningCircle size={20} aria-hidden="true" className="mt-0.5 flex-none" />{loadError}</p>}

      {restored && (
        <div role="status" className="notice notice-info max-w-xl flex-wrap items-center justify-between">
          <p>We put back what you had typed. Files are not kept, so choose them again.</p>
          <button type="button" className="btn btn-secondary" onClick={discardDraft}>Start over</button>
        </div>
      )}

      {errorKeys.length > 0 && (
        <div ref={summaryRef} role="alert" className="notice notice-danger max-w-xl items-start">
          <WarningCircle size={22} aria-hidden="true" className="mt-0.5 flex-none" />
          <div className="grid gap-2">
            <p className="font-semibold">{errorKeys.length === 1 ? 'Fix 1 thing to continue' : `Fix ${errorKeys.length} things to continue`}</p>
            <ul className="grid gap-1">
              {errorKeys.map((k) => (
                <li key={k}>
                  <a href={`#${FIELD_IDS[k]}`} className="text-[inherit] underline" onClick={(e) => { e.preventDefault(); document.getElementById(FIELD_IDS[k]!)?.focus(); }}>
                    {FIELD_LABELS[k]}
                  </a>: {shown[k]}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <Section n={1} title="About the resource">
        <fieldset className="grid gap-2" aria-describedby={shown.resourceType ? 'f-type-error' : undefined}>
          <legend className="field-label mb-1">Resource type<span className="required-mark" aria-hidden="true">*</span></legend>
          <div className="flex flex-wrap gap-2">
            {RESOURCE_TYPES.map((t, i) => (
              <label key={t} className="choice whitespace-nowrap">
                <input
                  id={i === 0 ? 'f-type' : undefined}
                  type="radio"
                  name="resourceType"
                  value={t}
                  checked={resourceType === t}
                  disabled={busy}
                  onChange={() => { setResourceType(t); clear('resourceType', 'academicYear'); }}
                />
                <span className="choice-mark" aria-hidden="true" />
                <span>{RESOURCE_TYPE_LABEL[t]}</span>
              </label>
            ))}
          </div>
          {shown.resourceType && (
            <p id="f-type-error" className="field-error"><WarningCircle size={18} aria-hidden="true" className="mt-0.5 flex-none" />{shown.resourceType}</p>
          )}
        </fieldset>

        <Field id="f-name" label="Resource name" required error={shown.resourceName} hint="A clear title, such as the exam session or the book title.">
          {(p) => (
            <input {...p} className="input" value={resourceName} maxLength={200} disabled={busy} autoComplete="off"
              placeholder="First semester examination" onChange={(e) => { setResourceName(e.target.value); clear('resourceName'); touch('resourceName'); }}
              onBlur={() => checkField('resourceName')} />
          )}
        </Field>

        {resourceType === 'past_question' && (
          <Field id="f-year" label="Academic year" required error={shown.academicYear} hint="The session the examination was written.">
            {(p) => (
              <select {...p} className="select" value={academicYear} disabled={busy} onChange={(e) => { setAcademicYear(e.target.value); clear('academicYear'); }}>
                <option value="">Choose a year</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
          </Field>
        )}
      </Section>

      <Section n={2} title="Which course is it for?">
        <Field id="f-college" label="College" required error={shown.collegeId}>
          {(p) => (
            <select {...p} className="select" value={collegeId} disabled={busy || colleges.length === 0} onChange={(e) => onCollege(e.target.value)}>
              <option value="">{colleges.length === 0 && !loadError ? 'Loading colleges…' : 'Choose a college'}</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </Field>
        <Field id="f-department" label="Department" required error={shown.departmentId} hint={!collegeId ? 'Choose a college first.' : undefined}>
          {(p) => (
            <select {...p} className="select" value={departmentId} disabled={busy || !collegeId} onChange={(e) => onDepartment(e.target.value)}>
              <option value="">Choose a department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
        </Field>
        <Field id="f-level" label="Level" required error={shown.levelId} hint={!departmentId ? 'Choose a department first.' : undefined}>
          {(p) => (
            <select {...p} className="select" value={levelId} disabled={busy || !departmentId} onChange={(e) => onLevel(e.target.value)}>
              <option value="">Choose a level</option>
              {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
        </Field>
        <Field id="f-course" label="Course" required error={shown.courseId} hint={!levelId ? 'Choose a level first.' : courses.length === 0 ? 'No course is listed at this level yet. Add yours below; it is created when your resource is published.' : undefined}>
          {(p) => (
            <select {...p} className="select" value={courseId} disabled={busy || !levelId} onChange={(e) => { setCourseId(e.target.value); clear('courseId', 'courseCode', 'courseTitle'); }}>
              <option value="">Choose a course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
              {levelId && <option value={NEW_COURSE}>My course is not listed</option>}
            </select>
          )}
        </Field>
        {adding && (
          <>
            <Field id="f-course-code" label="Course code" required error={shown.courseCode} hint="As on your course outline, for example CSC 101. A course already in the library is used as it is.">
              {(p) => (
                <input {...p} className="input" value={courseCode} maxLength={40} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  placeholder="CSC 101" onChange={(e) => { setCourseCode(e.target.value); clear('courseCode'); touch('courseCode'); }}
                  onBlur={() => checkField('courseCode')} />
              )}
            </Field>
            <Field id="f-course-title" label="Course title" required error={shown.courseTitle}>
              {(p) => (
                <input {...p} className="input" value={courseTitle} maxLength={200} disabled={busy} autoComplete="off"
                  placeholder="Introduction to Computer Science" onChange={(e) => { setCourseTitle(e.target.value); clear('courseTitle'); touch('courseTitle'); }}
                  onBlur={() => checkField('courseTitle')} />
              )}
            </Field>
          </>
        )}
        {course && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-[var(--radius-box)] border-2 border-ink px-4 py-3 text-sm">
            <dt className="text-ink-2">Course code</dt><dd className="type-code">{course.code}</dd>
            <dt className="text-ink-2">Course title</dt><dd>{course.title}</dd>
          </dl>
        )}
      </Section>

      <Section n={3} title="Add the files">
        <FilePicker files={files} onChange={(f) => { setFiles(f); clear('files'); }} limits={limits} error={shown.files} disabled={busy} />
      </Section>

      <Section n={4} title="Your name">
        <Field id="f-contributor" label="Your name" required error={shown.contributorName} hint="Shown with the resource. We do not verify names.">
          {(p) => (
            <input {...p} className="input" value={contributorName} maxLength={100} disabled={busy} autoComplete="name"
              onChange={(e) => { setContributorName(e.target.value); clear('contributorName'); touch('contributorName'); }}
              onBlur={() => checkField('contributorName')} />
          )}
        </Field>

        <div className="grid gap-3 pt-2">
          {busy && (
            <div id="upload-status" className="grid gap-2" role="status" aria-live="polite">
              <p className="font-medium">{statusText}</p>
              <div className="progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(uploader.progress * 100)}>
                <span style={{ transform: `scaleX(${uploader.phase === 'preparing' ? 0.02 : uploader.progress})` }} />
              </div>
              {uploader.phase === 'uploading' && files.length > 1 && (
                <p className="type-small text-ink-2 tabular">
                  {uploader.fileProgress.filter((p) => p >= 1).length} of {files.length} files sent
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <UploadSimple size={20} aria-hidden="true" />}
              {busy ? 'Uploading…' : 'Upload resource'}
            </button>
            {uploader.phase === 'uploading' && (
              <button type="button" className="btn btn-secondary" onClick={uploader.cancel}>Cancel upload</button>
            )}
          </div>
          <p className="type-small text-ink-2">
            Your resource is published as soon as the files pass our checks. By uploading you confirm you have the right to share it.
          </p>
        </div>
      </Section>
    </form>
  );
}
