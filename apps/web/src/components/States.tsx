'use client';

import type { ReactNode } from 'react';
import { ArrowClockwise, WarningCircle } from '@/components/icons';

/** Says what is missing, why it matters, and what to do next. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card p-6 md:p-10">
      <div className="flex max-w-[52ch] flex-col items-start gap-3">
        {icon && <span className="text-coral-text" aria-hidden="true">{icon}</span>}
        <h2 className="type-title">{title}</h2>
        {children && <p className="text-ink-2">{children}</p>}
        {action && <div className="mt-2 flex flex-wrap gap-3">{action}</div>}
      </div>
    </div>
  );
}

/** Calm, specific error with a way to recover. */
export function ErrorState({
  title = 'We could not load this page',
  message = 'Check your connection and try again.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="notice notice-danger items-start">
      <WarningCircle size={22} aria-hidden="true" className="mt-0.5 flex-none" />
      <div className="grid gap-2">
        <p className="font-bold">{title}</p>
        <p>{message}</p>
        {onRetry && (
          <div>
            <button type="button" className="btn btn-secondary" onClick={onRetry}>
              <ArrowClockwise size={18} aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
