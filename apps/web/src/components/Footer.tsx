import Link from 'next/link';
import { Logo } from './Logo';

const links = [
  { href: '/browse', label: 'Browse' },
  { href: '/search', label: 'Search' },
  { href: '/upload', label: 'Upload' },
  { href: '/admin/login', label: 'Admin sign in' },
];

export function Footer() {
  return (
    <footer className="mt-12 border-t-2 border-ink md:mt-20">
      <div className="page-container grid gap-6 py-8 md:grid-cols-[1.3fr_1fr] md:items-center md:gap-12">
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Logo markClassName="logo-mark-footer" />
            <p className="type-small font-semibold">Glorious Vision University</p>
          </div>
          <p className="type-small max-w-[56ch] text-ink-2">
            A shared library of past questions, textbooks and lecture notes. Contributor names are self-reported and
            are not verified.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center gap-y-1 md:justify-end">
            {links.map(({ href, label }, i) => (
              <li key={href} className="flex items-center">
                {i > 0 && <span aria-hidden="true" className="nav-dot px-1">•</span>}
                <Link href={href} className="inline-flex min-h-11 items-center px-2 text-base">{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="rule-double" aria-hidden="true" />
    </footer>
  );
}
