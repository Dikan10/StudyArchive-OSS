import Link from 'next/link';

export interface Crumb { label: string; href?: string }

/** Orientation for the College > Department > Level > Course hierarchy, with bullets between the steps. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-6">
      <ol className="flex flex-wrap items-center gap-x-1 text-sm">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="flex min-w-0 items-center gap-1">
              {item.href && !last ? (
                <Link href={item.href} className="inline-flex min-h-11 items-center text-ink-2 hover:text-ink">{item.label}</Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={last ? 'font-bold text-ink [overflow-wrap:anywhere]' : 'text-ink-2'}>{item.label}</span>
              )}
              {!last && <span aria-hidden="true" className="nav-dot px-1">•</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
