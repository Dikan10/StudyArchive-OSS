'use client';

import { useRef, useState } from 'react';
import { FormError, MIN_PASSWORD_LENGTH } from '@/components/admin/forms';
import { PasswordInput } from '@/components/admin/PasswordInput';
import { useToast } from '@/components/Toast';
import { Field } from '@/components/upload/Field';
import { ApiError, clientApi, errorMessage } from '@/lib/api';

type Errors = { current?: string; next?: string; repeat?: string };

/** Your own password. It asks for the current one, and it signs you out everywhere else. Every administrator has it. */
export function ChangePassword({ email }: { email: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLInputElement>(null);

  const edit = (set: (value: string) => void, key: keyof Errors) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setErrors((cur) => ({ ...cur, [key]: undefined }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    const errs: Errors = {};
    if (!current) errs.current = 'Enter your current password.';
    if (next.length < MIN_PASSWORD_LENGTH) errs.next = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    else if (next === current) errs.next = 'Choose a password that is different from your current one.';
    if (repeat !== next) errs.repeat = repeat ? 'The two passwords do not match.' : 'Type the new password again.';
    setErrors(errs);
    const first = errs.current ? currentRef : errs.next ? nextRef : errs.repeat ? repeatRef : null;
    if (first) return first.current?.focus();

    setBusy(true);
    try {
      await clientApi('/admin/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setRepeat('');
      toast.show('Password changed. You are signed out everywhere else.');
      currentRef.current?.focus(); // the form is empty again; the message above is read out by the toast region
    } catch (err) {
      if (err instanceof ApiError && (err.fields.currentPassword || err.fields.newPassword)) {
        setErrors({ current: err.fields.currentPassword, next: err.fields.newPassword });
        (err.fields.currentPassword ? currentRef : nextRef).current?.focus();
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid max-w-xl gap-5">
      {/* So a password manager knows which account the password belongs to. It is not shown and cannot be reached. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
      {formError && <FormError>{formError}</FormError>}
      <Field id="current-password" label="Current password" required error={errors.current}>
        {(p) => (
          <PasswordInput {...p} ref={currentRef} subject="current password" autoComplete="current-password" value={current} maxLength={200} onChange={edit(setCurrent, 'current')} />
        )}
      </Field>
      <Field id="new-password" label="New password" required hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} error={errors.next}>
        {(p) => (
          <PasswordInput {...p} ref={nextRef} subject="new password" autoComplete="new-password" value={next} maxLength={200} onChange={edit(setNext, 'next')} />
        )}
      </Field>
      <Field id="repeat-password" label="Repeat new password" required error={errors.repeat}>
        {(p) => (
          <PasswordInput {...p} ref={repeatRef} subject="repeated new password" autoComplete="new-password" value={repeat} maxLength={200} onChange={edit(setRepeat, 'repeat')} />
        )}
      </Field>
      <div>
        <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-busy={busy}>
          {busy && <span className="spinner" aria-hidden="true" />}
          Change password
        </button>
      </div>
    </form>
  );
}
