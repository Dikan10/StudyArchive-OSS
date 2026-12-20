'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeSlash, WarningCircle } from '@/components/icons';
import { ApiError, clientApi } from '@/lib/api';
import { Field } from '@/components/upload/Field';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // After a failed sign-in, return focus to the password field. The inputs are disabled while the request
  // runs, so this waits (in an effect) until they are enabled again.
  useEffect(() => {
    if (formError && !busy) passwordRef.current?.focus();
  }, [formError, busy]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const errs: typeof fieldErrors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'Enter a valid email address.';
    if (!password) errs.password = 'Enter your password.';
    setFieldErrors(errs);
    if (errs.email) return emailRef.current?.focus();
    if (errs.password) return passwordRef.current?.focus();

    setBusy(true);
    try {
      await clientApi('/admin/login', { method: 'POST', body: { email: email.trim(), password } });
      router.replace('/admin');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="page-container section">
      <div className="grid max-w-md gap-8">
        <header className="grid gap-2">
          <p className="type-eyebrow">Administrators only</p>
          <h1 className="type-h1">Sign in to the admin area</h1>
          <p className="text-ink-2">Review reported resources and manage the library.</p>
        </header>

        <form onSubmit={submit} noValidate className="grid gap-5">
          {formError && (
            <p role="alert" className="notice notice-danger"><WarningCircle size={20} aria-hidden="true" className="mt-0.5 flex-none" />{formError}</p>
          )}
          <Field id="admin-email" label="Email" required error={fieldErrors.email}>
            {(p) => (
              <input {...p} ref={emailRef} type="email" inputMode="email" autoComplete="username" className="input" value={email}
                onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            )}
          </Field>
          <Field id="admin-password" label="Password" required error={fieldErrors.password}>
            {(p) => (
              <div className="relative">
                <input {...p} ref={passwordRef} type={show ? 'text' : 'password'} autoComplete="current-password" className="input pe-12" value={password}
                  onChange={(e) => setPassword(e.target.value)} disabled={busy} />
                <button type="button" className="icon-btn absolute end-0 top-0" onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
                  {show ? <EyeSlash size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>
              </div>
            )}
          </Field>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}
              Sign in
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
