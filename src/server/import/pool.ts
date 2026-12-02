// Runs an async worker over a list with a limit on concurrency. At most
// `concurrency` workers take items from the shared cursor at a time. This
// limits photo downloads and media-file reads. So a large import cannot open
// thousands of sockets or file handles, or put all data in memory at once.
export async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  // The first failure. No item starts after it. The pool throws it only after
  // the running items finish, so the caller can clean up while no worker
  // writes.
  const failures: unknown[] = [];
  async function run(): Promise<void> {
    // Each pool worker takes one item at a time. The await in the loop is
    // necessary, because it limits concurrency to the number of workers.
    while (failures.length === 0 && next < items.length) {
      const i = next;
      next += 1;
      try {
        // eslint-disable-next-line no-await-in-loop -- bounding concurrency to the worker count is the point
        await worker(items[i]!);
      } catch (error) {
        failures.push(error);
      }
    }
  }
  const workers = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workers }, run));
  if (failures.length > 0) {
    const [first] = failures;
    throw first instanceof Error ? first : new Error(String(first));
  }
}
