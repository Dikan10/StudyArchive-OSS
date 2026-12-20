'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PencilSimple } from '@/components/icons';
import { useToast } from '@/components/Toast';
import { Field } from '@/components/upload/Field';
import { ApiError, clientApi, errorMessage } from '@/lib/api';

export interface EditField {
  /** The field name the API uses. */
  key: string;
  label: string;
  value: string;
  maxLength: number;
  placeholder?: string;
  hint?: string;
}

/**
 * One row of an admin list with a "Rename" (or "Edit") button that opens a small form under it.
 * The row stays on screen while the form is open. Errors from the server appear under the field they belong to,
 * Escape closes the form, and focus goes back to the button when it closes.
 */
export function InlineEdit({
  idPrefix,
  subject,
  verb = 'Rename',
  fields,
  endpoint,
  onSaved,
  saved,
  display,
  meta,
}: {
  idPrefix: string;
  /** What is being changed. It completes the button's accessible name: "Rename College of Law". */
  subject: string;
  verb?: string;
  fields: EditField[];
  /** The PATCH address, without /api. */
  endpoint: string;
  onSaved: () => void;
  /** The confirmation shown once the change is saved. */
  saved: (values: Record<string, string>) => string;
  /** The row's content on the left. */
  display: ReactNode;
  /** Quieter content on the right, before the button. */
  meta?: ReactNode;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);

  function start() {
    setValues(Object.fromEntries(fields.map((f) => [f.key, f.value])));
    setErrors({});
    setOpen(true);
  }

  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const tidy = Object.fromEntries(fields.map((f) => [f.key, (values[f.key] ?? '').trim().replace(/\s+/g, ' ')]));
    if (fields.every((f) => tidy[f.key] === f.value)) return close(); // nothing changed
    setBusy(true);
    setErrors({});
    try {
      await clientApi(endpoint, { method: 'PATCH', body: tidy });
      toast.show(saved(tidy));
      setOpen(false);
      onSaved();
      requestAnimationFrame(() => trigger.current?.focus());
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) setErrors(err.fields);
      else setErrors({ [fields[0]!.key]: errorMessage(err) });
      requestAnimationFrame(() => first.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">{display}</div>
        <div className="flex items-center gap-3">
          {meta}
          {!open && (
            <button ref={trigger} type="button" className="btn btn-ghost" aria-label={`${verb} ${subject}`} onClick={start}>
              <PencilSimple size={18} aria-hidden="true" />
              {verb}
            </button>
          )}
        </div>
      </div>

      {open && (
        <form
          onSubmit={submit}
          onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
          noValidate
          aria-label={`${verb} ${subject}`}
          className="mt-3 grid max-w-xl gap-4 rounded-[var(--radius-box)] border-2 border-ink p-4"
        >
          {fields.map((f, i) => (
            <Field key={f.key} id={`${idPrefix}-${f.key}`} label={f.label} hint={f.hint} error={errors[f.key]}>
              {(p) => (
                <input
                  {...p}
                  ref={i === 0 ? first : undefined}
                  className="input"
                  value={values[f.key] ?? ''}
                  maxLength={f.maxLength}
                  autoComplete="off"
                  placeholder={f.placeholder}
                  disabled={busy}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [f.key]: e.target.value }));
                    setErrors((er) => { const n = { ...er }; delete n[f.key]; return n; });
                  }}
                />
              )}
            </Field>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}
              Save
            </button>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
