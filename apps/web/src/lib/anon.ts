const KEY = 'gvu-anon-id';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Short-lived random identifier sent with reports for abuse control. It is not an
 * identity: it rotates weekly, and the server stores only a keyed hash of it.
 */
export function getAnonId(): string | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const { id, at } = JSON.parse(raw) as { id: string; at: number };
      if (id && Date.now() - at < MAX_AGE_MS) return id;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, JSON.stringify({ id, at: Date.now() }));
    return id;
  } catch {
    return undefined; // storage blocked: the server falls back to network signals
  }
}
