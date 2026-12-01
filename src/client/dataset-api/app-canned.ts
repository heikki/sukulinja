// An AppApi for tests. Each call answers with what the test gave for its
// name. A call the test gave nothing for answers undefined. It keeps no
// rules. It records each call by name and input, so a test can tell what
// was asked.

import type { AppApi } from './app';
import type { Call } from './memory';

export interface CannedAppApi extends AppApi {
  calls: Call[];
}

export function cannedAppApi(answers: Partial<AppApi> = {}): CannedAppApi {
  const calls: Call[] = [];
  const given = answers as Record<
    string,
    ((...args: unknown[]) => Promise<unknown>) | undefined
  >;
  const target: Partial<CannedAppApi> = {};
  return new Proxy(target as CannedAppApi, {
    get(_, name): unknown {
      if (name === 'calls') return calls;
      // Not a promise, so `then` isn't one of its calls.
      if (typeof name !== 'string' || name === 'then') return undefined;
      return async (...args: unknown[]) => {
        const input = args[0] instanceof AbortSignal ? undefined : args[0];
        calls.push({ name, input });
        return await (given[name]?.(...args) ?? Promise.resolve(undefined));
      };
    }
  });
}
