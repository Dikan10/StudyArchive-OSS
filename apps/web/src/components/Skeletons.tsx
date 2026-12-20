/** Skeletons match the final layout so nothing jumps when content arrives. */
export function RowsSkeleton({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="border-t-2 border-ink">
      <span className="visually-hidden">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid gap-2 border-b border-line-strong py-4" aria-hidden="true">
          <span className="skeleton h-5 w-2/3" />
          <span className="skeleton h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton({ label = 'Loading page' }: { label?: string }) {
  return (
    <div className="page-container section">
      <span className="skeleton mb-6 h-4 w-48" aria-hidden="true" />
      <span className="skeleton mb-3 h-9 w-2/3 max-w-lg" aria-hidden="true" />
      <span className="skeleton mb-10 h-5 w-1/2 max-w-md" aria-hidden="true" />
      <RowsSkeleton label={label} />
    </div>
  );
}
