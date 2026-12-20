// In production the site and the API share one address (Vercel routes /api to the API service), so the browser calls
// /api on the same address: nothing to configure, and the administrator's sign-in cookie is never a cross-site cookie.
// Locally the API runs on its own port, set in .env.local.
const PUBLIC_URL = (process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000')).replace(/\/+$/, '');
// The Next.js server reaches the API privately. On Vercel this address is put in place by the service binding.
const INTERNAL_URL = (process.env.API_INTERNAL_URL ?? PUBLIC_URL).replace(/\/+$/, '');

/** Absolute URL for a path on the API, for use in the browser (images, iframes). */
export const apiUrl = (path: string) => `${PUBLIC_URL}${path}`;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
    public extra: Record<string, any> = {},
  ) {
    super(message);
  }
}

async function toError(res: Response): Promise<ApiError> {
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const e = body?.error;
  const { code, message, fields, ...extra } = e ?? {};
  return new ApiError(
    res.status,
    code ?? 'request_failed',
    message ?? 'Something went wrong. Try again.',
    fields ?? {},
    extra,
  );
}

const NETWORK_MESSAGE = 'We could not reach the library. Check your connection and try again.';

/** Server-side GET used by server components. */
export async function serverGet<T>(path: string, opts: { revalidate?: number } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${INTERNAL_URL}/api${path}`, {
      ...(opts.revalidate ? { next: { revalidate: opts.revalidate } } : { cache: 'no-store' as const }),
    });
  } catch (err) {
    // Goes to the runtime log: on a server the person only sees the generic message, and this says why.
    console.error(`API request to ${path} failed (API address "${INTERNAL_URL}"):`, (err as Error).message);
    throw new ApiError(0, 'network', NETWORK_MESSAGE);
  }
  if (!res.ok) throw await toError(res);
  return res.json() as Promise<T>;
}

/** Browser-side request. Sends cookies so the admin session works. */
export async function clientApi<T>(
  path: string,
  opts: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${PUBLIC_URL}/api${path}`, {
      method: opts.method ?? 'GET',
      credentials: 'include',
      headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', NETWORK_MESSAGE);
  }
  if (!res.ok) throw await toError(res);
  return res.json() as Promise<T>;
}

/** Turns any thrown value into a message that says what happened and what to do. */
export const errorMessage = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
