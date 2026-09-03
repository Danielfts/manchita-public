/**
 * Maps over `items` running at most `limit` workers at a time, preserving
 * input order in the results.
 *
 * Used to bound CPU-bound work such as bcrypt hashing: `bcrypt.hash` runs on
 * the libuv threadpool (default size 4), so firing an unbounded `Promise.all`
 * over hundreds of items would monopolise that pool against every other
 * fs/crypto consumer in the process.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await worker(items[index], index);
      }
    },
  );

  await Promise.all(runners);
  return results;
}
