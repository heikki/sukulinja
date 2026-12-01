// An AppApi for tests. Each call answers with what the test gave for its
// name. A call the test gave nothing for answers undefined. It keeps no
// rules. It records each call by name and arguments, so a test can tell
// what was asked.

import type { AppApi } from './app';

export interface CannedAppApi extends AppApi {
  calls: Array<{ name: string; args: unknown[] }>;
}

export function cannedAppApi(answers: Partial<AppApi> = {}): CannedAppApi {
  const calls: CannedAppApi['calls'] = [];
  const given = answers as Record<
    string,
    ((...args: unknown[]) => Promise<unknown>) | undefined
  >;
  const target = { calls };
  return new Proxy(target as CannedAppApi, {
    get(_, name): unknown {
      if (name === 'calls') return calls;
      // Not a promise, so `then` isn't one of its calls.
      if (typeof name !== 'string' || name === 'then') return undefined;
      return async (...args: unknown[]) => {
        calls.push({ name, args });
        return await (given[name]?.(...args) ?? Promise.resolve(undefined));
      };
    }
  });
}
