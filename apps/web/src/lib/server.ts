import { notFound } from 'next/navigation';
import { ApiError, serverGet } from './api';

/** Server GET that turns a 404 from the API into the app's not-found page. */
export async function getOrNotFound<T>(path: string, opts: { revalidate?: number } = {}): Promise<T> {
  try {
    return await serverGet<T>(path, opts);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
}
