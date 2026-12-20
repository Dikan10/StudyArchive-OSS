'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from '@/components/icons';

/**
 * Modal built on the native <dialog>: focus is trapped, the page behind is inert,
 * Escape closes it and focus returns to the trigger on close.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      document.body.style.overflow = 'hidden';
    } else if (!open && dialog.open) {
      dialog.close();
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={() => {
        document.body.style.overflow = '';
        returnFocus.current?.focus();
        onClose();
      }}
      onCancel={(e) => { if (!dismissible) e.preventDefault(); }}
      onClick={(e) => { if (dismissible && e.target === ref.current) ref.current?.close(); }}
    >
      {open && (
        <div className="grid gap-5 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="grid gap-1">
              <h2 id={titleId} className="type-h2">{title}</h2>
              {description && <p id={descId} className="text-ink-2">{description}</p>}
            </div>
            {dismissible && (
              <button type="button" className="icon-btn -me-2 -mt-2" aria-label="Close" onClick={() => ref.current?.close()}>
                <X size={20} aria-hidden="true" />
              </button>
            )}
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
