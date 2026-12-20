import Link from 'next/link';
import { ArrowRight } from '@/components/icons';

export interface BrowseItem {
  key: string;
  href: string;
  title: string;
  detail?: string;
  code?: string;
}

/** One level of the College > Department > Level > Course hierarchy. */
export function BrowseList({ items }: { items: BrowseItem[] }) {
  return (
    <ul className="index-list">
      {items.map((item, i) => (
        <li key={item.key} className="index-row reveal" style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
          <div className="grid gap-1">
            <Link href={item.href} className="row-link type-h3">
              {item.code && <span className="type-tag me-3">{item.code}</span>}
              {item.title}
            </Link>
            {item.detail && <p className="type-small text-ink-2">{item.detail}</p>}
          </div>
          <ArrowRight size={20} aria-hidden="true" className="row-arrow rtl:rotate-180" />
        </li>
      ))}
    </ul>
  );
}
