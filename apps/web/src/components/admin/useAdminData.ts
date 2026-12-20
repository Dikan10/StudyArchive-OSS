'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, clientApi } from '@/lib/api';

/** Loads an admin endpoint; a 401 sends the person to the sign-in page. */
export function useAdminData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    setLoading(true);
    setError(null);
    clientApi<T>(path)
      .then((d) => { if (alive) setData(d); })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          window.location.assign('/admin/login');
          return;
        }
        setError(e instanceof ApiError ? e : new ApiError(0, 'unknown', 'Something went wrong. Try again.'));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}
