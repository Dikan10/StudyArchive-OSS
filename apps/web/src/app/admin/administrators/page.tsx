'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, DiceFive, Plus, Prohibit } from '@/components/icons';
import { useAdmin } from '@/components/admin/AdminContext';
import { FormError, MIN_PASSWORD_LENGTH } from '@/components/admin/forms';
import { PasswordInput } from '@/components/admin/PasswordInput';
import { useAdminData } from '@/components/admin/useAdminData';
import { Dialog } from '@/components/Dialog';
import { RowsSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { useToast } from '@/components/Toast';
import { Field } from '@/components/upload/Field';
import { ApiError, clientApi, errorMessage } from '@/lib/api';
import { formatDate, plural } from '@/lib/format';
import { generatePassword } from '@/lib/password';
import type { AdminAccount } from '@/lib/types';

const EMAIL = /^\S+@\S+\.\S+$/;

/** Every account, with a button to switch it off or on. Your own account has none: you cannot switch yourself off. */
function Accounts({ admins, onChanged }: { admins: AdminAccount[]; onChanged: () => void }) {
  const toast = useToast();
  const [switchingOn, setSwitchingOn] = useState<string | null>(null); // the id of the account being switched on
  const [confirming, setConfirming] = useState<AdminAccount | null>(null); // the account in the "switch off" dialog
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusAfterReload = useRef<string | null>(null);

  // The list is sorted (switched-off accounts go last), so a reload can move the row, and a moved button loses focus.
  // Put focus back on the button of the account that was just changed, once the new list is on screen.
  useEffect(() => {
    const id = focusAfterReload.current;
    if (!id) return;
    focusAfterReload.current = null;
    document.getElementById(`switch-${id}`)?.focus();
  }, [admins]);

  const setActive = (admin: AdminAccount, isActive: boolean) =>
    clientApi(`/admin/admins/${admin.id}`, { method: 'PATCH', body: { isActive } });

  // Switching on gives access back, and it can be undone at once, so it does not ask first.
  async function switchOn(admin: AdminAccount) {
    if (switchingOn !== null) return;
    setSwitchingOn(admin.id);
    try {
      await setActive(admin, true);
      toast.show(`${admin.email} can sign in again.`);
      focusAfterReload.current = admin.id;
      onChanged();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSwitchingOn(null);
    }
  }

  async function switchOff(e: React.FormEvent) {
    e.preventDefault();
    if (!confirming || busy) return;
    setBusy(true);
    setError(null);
    try {
      await setActive(confirming, false);
      toast.show(`${confirming.email} is switched off.`);
      focusAfterReload.current = confirming.id;
      setConfirming(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="mt-3 border-t-2 border-ink">
        {admins.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line-strong py-3">
            <div className="grid min-w-0 gap-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-all font-medium">{a.email}</span>
                {a.role === 'owner' && <span className="chip">Owner</span>}
                {a.isYou && <span className="chip chip-accent">You</span>}
                {!a.isActive && <span className="chip chip-warn"><Prohibit size={14} aria-hidden="true" />Switched off</span>}
              </p>
              <p className="type-small text-ink-2">Added {formatDate(a.createdAt)}</p>
            </div>
            {/* aria-disabled and not disabled: a button that becomes disabled while it has focus drops the focus to the top of the page. */}
            {!a.isYou && (a.isActive ? (
              <button id={`switch-${a.id}`} type="button" className="btn btn-secondary" aria-label={`Switch off ${a.email}`} onClick={() => { setError(null); setConfirming(a); }}>
                Switch off
              </button>
            ) : (
              <button
                id={`switch-${a.id}`}
                type="button"
                className="btn btn-secondary"
                aria-label={`Switch on ${a.email}`}
                aria-disabled={switchingOn !== null}
                aria-busy={switchingOn === a.id}
                onClick={() => switchOn(a)}
              >
                {switchingOn === a.id && <span className="spinner" aria-hidden="true" />}
                Switch on
              </button>
            ))}
          </li>
        ))}
      </ul>

      <Dialog
        open={confirming !== null}
        onClose={() => { setConfirming(null); setError(null); }}
        title="Switch off this account?"
        description="The person is signed out straight away and cannot sign in until you switch the account back on."
        dismissible={!busy}
      >
        {confirming && (
          <form onSubmit={switchOff} noValidate className="grid gap-5">
            <p className="break-all font-medium">{confirming.email}</p>
            {error && <FormError>{error}</FormError>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-secondary" aria-disabled={busy} onClick={() => { if (!busy) setConfirming(null); }}>Cancel</button>
              {/* Not the red button: switching off can be undone, and the red one is kept for deleting a resource for good. */}
              <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-busy={busy}>
                {busy && <span className="spinner" aria-hidden="true" />}
                Switch off
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

/** Email and a starting password. The password is shown once afterwards, because it cannot be read back from the server. */
function AddAdministrator({ onAdded }: { onAdded: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ email: string; password: string } | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const addedRef = useRef<HTMLDivElement>(null);
  const shownPasswordRef = useRef<HTMLElement>(null);

  // The message holds the password the person needs, so it takes focus when it appears and a screen reader reads it out.
  useEffect(() => { if (added) addedRef.current?.focus(); }, [added]);

  function generate() {
    setPassword(generatePassword());
    setShow(true); // so the owner can see what was made
    setErrors((cur) => ({ ...cur, password: undefined }));
    passwordRef.current?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    const tidy = email.trim();
    const errs: typeof errors = {};
    if (!EMAIL.test(tidy)) errs.email = 'Enter a valid email address.';
    if (password.length < MIN_PASSWORD_LENGTH) errs.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    setErrors(errs);
    if (errs.email) return emailRef.current?.focus();
    if (errs.password) return passwordRef.current?.focus();

    setBusy(true);
    try {
      const res = await clientApi<{ admin: AdminAccount }>('/admin/admins', { method: 'POST', body: { email: tidy, password } });
      setAdded({ email: res.admin.email, password });
      setEmail('');
      setPassword('');
      setShow(false);
      onAdded();
    } catch (err) {
      if (err instanceof ApiError && (err.fields.email || err.fields.password)) {
        setErrors({ email: err.fields.email, password: err.fields.password });
        (err.fields.email ? emailRef : passwordRef).current?.focus();
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show('Password copied.');
    } catch {
      // Some browsers refuse clipboard access. Select the password, so copying it by hand is one keystroke.
      if (shownPasswordRef.current) window.getSelection()?.selectAllChildren(shownPasswordRef.current);
      toast.show('We could not copy it. The password is selected, so you can copy it yourself.', 'error');
    }
  }

  return (
    <section aria-labelledby="add-admin-title" className="card p-5 md:p-6">
      <h2 id="add-admin-title" className="type-h3 uppercase tracking-wide">Add an administrator</h2>
      <p className="type-body mt-2 text-ink-2">
        Set a starting password and pass it on to them privately. After they sign in, they can change it with Change password at the top of the page.
      </p>

      <form onSubmit={submit} noValidate className="mt-5 grid max-w-xl gap-5">
        {formError && <FormError>{formError}</FormError>}
        <Field id="new-admin-email" label="Email" required error={errors.email}>
          {(p) => (
            <input
              {...p}
              ref={emailRef}
              type="email"
              inputMode="email"
              autoComplete="off"
              className="input"
              value={email}
              maxLength={254}
              onChange={(e) => { setEmail(e.target.value); setErrors((cur) => ({ ...cur, email: undefined })); }}
            />
          )}
        </Field>
        <Field id="new-admin-password" label="Starting password" required hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} error={errors.password}>
          {(p) => (
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="min-w-0 sm:flex-1">
                <PasswordInput
                  {...p}
                  ref={passwordRef}
                  subject="starting password"
                  autoComplete="new-password"
                  value={password}
                  maxLength={200}
                  visible={show}
                  onVisibleChange={setShow}
                  onChange={(e) => { setPassword(e.target.value); setErrors((cur) => ({ ...cur, password: undefined })); }}
                />
              </div>
              <button type="button" className="btn btn-secondary sm:flex-none" onClick={generate}>
                <DiceFive size={18} aria-hidden="true" />Generate password
              </button>
            </div>
          )}
        </Field>
        <div>
          <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-busy={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
            Add administrator
          </button>
        </div>
      </form>

      {added && (
        <div
          ref={addedRef}
          tabIndex={-1}
          role="group"
          aria-labelledby="added-title"
          aria-describedby="added-hint"
          className="notice notice-info mt-6 max-w-xl flex-col gap-3"
        >
          <p id="added-title" className="font-medium"><span className="break-all">{added.email}</span> can now sign in.</p>
          <p id="added-hint" className="type-small">Give them this starting password privately. It is not shown again.</p>
          <code ref={shownPasswordRef} className="select-all break-all rounded-[var(--radius-box)] border-2 border-ink bg-raised px-3 py-2 font-mono text-base">{added.password}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => copy(added.password)}>
              <Copy size={18} aria-hidden="true" />Copy password
            </button>
            {/* The message goes away, and with it the button that had focus, so focus moves on to the form for the next person. */}
            <button type="button" className="btn btn-secondary" onClick={() => { setAdded(null); emailRef.current?.focus(); }}>Done</button>
          </div>
        </div>
      )}
    </section>
  );
}

export default function AdministratorsPage() {
  const { isOwner } = useAdmin();
  const { data, error, loading, reload } = useAdminData<{ admins: AdminAccount[] }>(isOwner ? '/admin/admins' : null);

  // The link to this page is only shown to the owner; this is for someone who types the address.
  if (!isOwner) {
    return (
      <>
        <header className="mb-8">
          <h1 className="type-h1">Administrators</h1>
        </header>
        <EmptyState title="Only the owner can manage administrators">
          The owner adds new administrators and switches accounts off. You can change your own password with Change password at the top of the page.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Administrators</h1>
        <p className="type-body text-ink-2">
          Everyone listed here can sign in and manage the library. As the owner, you decide who is on this list: add people who need
          access, and switch an account off when someone no longer does. Accounts are never deleted, so the action history still shows
          who made each decision.
        </p>
      </header>

      {loading && !data ? <RowsSkeleton label="Loading administrators" rows={3} />
        : error || !data ? <ErrorState message={error?.message} onRetry={reload} />
        : (
          <div className="grid gap-6">
            <section aria-labelledby="accounts-title" className="card p-5 md:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="accounts-title" className="type-h3 uppercase tracking-wide">Accounts</h2>
                <p className="type-small tabular text-ink-2">{plural(data.admins.length, 'account')}</p>
              </div>
              <Accounts admins={data.admins} onChanged={reload} />
            </section>
            <AddAdministrator onAdded={reload} />
          </div>
        )}
    </>
  );
}
