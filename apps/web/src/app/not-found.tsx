import Link from 'next/link';
import { EmptyState } from '@/components/States';

export default function NotFound() {
  return (
    <div className="page-container section">
      <EmptyState
        title="We could not find that page"
        action={
          <>
            <Link href="/browse" className="btn btn-primary no-underline">Browse the library</Link>
            <Link href="/search" className="btn btn-secondary no-underline">Search</Link>
          </>
        }
      >
        The link may be out of date, or the resource may have been removed.
      </EmptyState>
    </div>
  );
}
