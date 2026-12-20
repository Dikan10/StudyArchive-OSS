'use client';

import { ErrorState } from '@/components/States';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page-container section">
      <ErrorState
        title="We could not load this page"
        message="The library may be busy or your connection may have dropped. Try again in a moment."
        onRetry={reset}
      />
    </div>
  );
}
