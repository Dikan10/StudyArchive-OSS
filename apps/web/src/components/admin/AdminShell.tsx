'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { AdminProvider } from '@/components/admin/AdminContext';
import { BookOpenText, Buildings, ChartBar, ClockCounterClockwise, Key, ListChecks, SignOut, UsersThree } from '@/components/icons';
import { ApiError, clientApi } from '@/lib/api';
import { PageSkeleton } from '../Skeletons';
import { ErrorState } from '../States';

const nav = [
  { href: '/admin', label: 'Review queue', icon: ListChecks, exact: true },
  { href: '/admin/departments', label: 'Departments', icon: Buildings },
  { href: '/admin/courses', label: 'Courses', icon: BookOpenText },
  { href: '/admin/actions', label: 'Action history', icon: ClockCounterClockwise },
  { href: '/admin/metrics', label: 'Metrics', icon: ChartBar },
  // Only the owner, the original administrator, manages the other administrators.
  { href: '/admin/administrators', label: 'Administrators', icon: UsersThree, ownerOnly: true },
];

/** Every admin page except sign-in requires a verified administrator session. */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === '/admin/login';
  const [me, setMe] = useState<{ email: string; role: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLogin) return;
    let alive = true;
    clientApi<{ admin: { email: string; role: string } }>('/admin/me')
      .then((r) => { if (alive) setMe({ email: r.admin.email, role: r.admin.role }); })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) router.replace('/admin/login');
        else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      });
    return () => { alive = false; };
  }, [isLogin, router, pathname]);

  if (isLogin) return <>{children}</>;
  if (error) return <div className="page-container section"><ErrorState message={error} onRetry={() => window.location.reload()} /></div>;
  if (!me) return <PageSkeleton label="Checking your session" />;

  const isOwner = me.role === 'owner';

  async function signOut() {
    await clientApi('/admin/logout', { method: 'POST', body: {} }).catch(() => undefined);
    router.replace('/admin/login');
  }

  return (
    <AdminProvider value={{ email: me.email, role: me.role, isOwner }}>
      <div className="page-container section">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b-2 border-ink pb-4">
          <nav aria-label="Admin">
            <ul className="flex flex-wrap gap-2">
              {nav.filter((item) => !item.ownerOnly || isOwner).map(({ href, label, icon: Icon, exact }) => {
                const current = exact ? pathname === href : pathname.startsWith(href);
                return (
                  <li key={href}>
                    <Link href={href} aria-current={current ? 'page' : undefined} className="filter-link gap-2 no-underline">
                      <Icon size={18} aria-hidden="true" />{label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="type-small text-ink-2 break-all">{me.email}</p>
            <Link href="/admin/password" aria-current={pathname === '/admin/password' ? 'page' : undefined} className="btn btn-secondary no-underline">
              <Key size={18} aria-hidden="true" />Change password
            </Link>
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              <SignOut size={18} aria-hidden="true" />Sign out
            </button>
          </div>
        </div>
        {children}
      </div>
    </AdminProvider>
  );
}
