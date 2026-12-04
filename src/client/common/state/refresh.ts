// The one place that reads shown data again after a write. Each write
// operation names the data that it changes (`changes` in shared/operations).
// The stores do not read the data of other stores again by hand.

import { ApiError } from '@/client/common/data/dataset-api';
import type { AnyOperation, Shown } from '@/shared/operations';

// It reads the named data again. One call reads each named part once.
type Reread = (shown: ReadonlySet<Shown>) => Promise<void>;

// It gets the number of writes that are not done, with their reads, after
// each change of that number.
export type Writing = (count: number) => void;

// The client calls the API as usual. After a write succeeds, the call waits
// for `reread`, and then it gives the answer of the write. A failed read keeps
// the old data, and the write still counts as done. So a caller does not send
// the write again. An error that is not an ApiError is a bug, and the wrapper
// reports it.
export function rereading<Api extends object>(
  api: Api,
  table: Record<string, AnyOperation>,
  reread: Reread,
  writing: Writing = () => undefined
): Api {
  let count = 0;
  return new Proxy(api, {
    get(target, name, receiver): unknown {
      const value: unknown = Reflect.get(target, name, receiver);
      const changes =
        typeof name === 'string' && Object.hasOwn(table, name)
          ? table[name]?.changes
          : undefined;
      if (changes === undefined || typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        writing(++count);
        try {
          const out: unknown = await value.apply(target, args);
          await reread(new Set(changes)).catch((err: unknown) => {
            if (!(err instanceof ApiError)) reportError(err);
          });
          return out;
        } finally {
          writing(--count);
        }
      };
    }
  });
}
