/**
 * Runs `fn` over `items`, at most `limit` at a time, and returns the results in the order of `items`.
 *
 * For requests to object storage: one after another is slow, because each is a round trip, and all at once would hold
 * every file in memory. If one call throws, the returned promise rejects with that error.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < items.length; i = next++) {
      results[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
