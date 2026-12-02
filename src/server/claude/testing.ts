// Helpers for tests of the key. The tests of a file run with no credentials in
// the environment, whatever the shell has.

import { afterEach, beforeEach } from 'bun:test';

import { ENVIRONMENT_KEYS } from './key-operations';

export function withoutEnvironmentKeys() {
  const saved = new Map<string, string | undefined>();
  beforeEach(() => {
    for (const n of ENVIRONMENT_KEYS) {
      saved.set(n, process.env[n]);
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- an unset variable is what's tested
      delete process.env[n];
    }
  });
  afterEach(() => {
    for (const n of ENVIRONMENT_KEYS) {
      const v = saved.get(n);
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- put back as it was
      if (v === undefined) delete process.env[n];
      else process.env[n] = v;
    }
  });
}
