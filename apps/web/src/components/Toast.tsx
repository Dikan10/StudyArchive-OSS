'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle, WarningCircle, X } from '@/components/icons';

type Tone = 'success' | 'error';
interface ToastItem { id: number; message: string; tone: Tone }

const ToastContext = createContext<{ show: (message: string, tone?: Tone) => void }>({ show: () => undefined });
export const useToast = () => useContext(ToastContext);

/**
 * Success toasts clear themselves after 4 seconds. Errors stay until dismissed so
 * they can be read and acted on. The region is polite and never steals focus.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setItems((cur) => cur.filter((t) => t.id !== id)), []);
  const show = useCallback((message: string, tone: Tone = 'success') => {
    const id = next.current++;
    setItems((cur) => [...cur.slice(-2), { id, message, tone }]);
    if (tone === 'success') setTimeout(() => dismiss(id), 4000);
  }, [dismiss]);
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        style={{ zIndex: 'var(--z-toast)' }}
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={`toast-in notice pointer-events-auto w-full max-w-md items-start shadow-lg ${t.tone === 'error' ? 'notice-danger' : ''}`}
          >
            {t.tone === 'error'
              ? <WarningCircle size={22} aria-hidden="true" className="mt-0.5 flex-none" />
              : <CheckCircle size={22} weight="fill" aria-hidden="true" className="mt-0.5 flex-none text-ink" />}
            <p className="flex-1">{t.message}</p>
            <button type="button" className="icon-btn -m-2" aria-label="Dismiss message" onClick={() => dismiss(t.id)}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
