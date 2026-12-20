'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { UploadSimple } from '@/components/icons';

const links = [
  { href: '/browse', label: 'Browse' },
  { href: '/search', label: 'Search' },
];

/**
 * Logo on the left, section links and the Upload button on the right (the layout people expect). Source order is the
 * reading and tab order at every width. On phones the logo takes the first row and the rest sit below it.
 */
export function NavLinks({ logo }: { logo: ReactNode }) {
  const pathname = usePathname();
  const on = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-x-2">
      <div className="basis-full sm:me-auto sm:basis-auto">{logo}</div>
      <ul className="flex items-center gap-2">
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} aria-current={on(href) ? 'page' : undefined} className="nav-link">{label}</Link>
          </li>
        ))}
      </ul>
      {/* Secondary on purpose: the page's own main action is the one filled button. It fills when you are on Upload. */}
      <Link href="/upload" aria-current={on('/upload') ? 'page' : undefined} className="btn btn-secondary ms-auto sm:ms-0">
        {/* Decorative; hidden on the narrowest phones so the row stays on one line. */}
        <UploadSimple size={18} aria-hidden="true" className="hidden min-[24rem]:block" />
        Upload
      </Link>
    </nav>
  );
}
