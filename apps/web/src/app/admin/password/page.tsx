'use client';

import { useAdmin } from '@/components/admin/AdminContext';
import { ChangePassword } from '@/components/admin/ChangePassword';

/** Open to every administrator, not only the owner. */
export default function ChangePasswordPage() {
  const { email } = useAdmin();

  return (
    <>
      <header className="mb-8 grid gap-2">
        <h1 className="type-h1">Change password</h1>
        <p className="type-body text-ink-2">Changing it signs you out everywhere else. You stay signed in here.</p>
      </header>
      <div className="card p-5 md:p-6">
        <ChangePassword email={email} />
      </div>
    </>
  );
}
