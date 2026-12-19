// The tests of a file run with no credentials in the environment, whatever the
// shell has.

import { afterEach, beforeEach } from 'bun:test';

import { ENVIRONMENT_KEYS } from './key-operations';

export function withoutEnvironmentKeys() {
  const saved = new Map<string, string | undefined>();
  beforeEach(() => {
    for (const n of ENVIRONMENT_KEYS) {
      saved.set(n, process.env[n]);
      delete process.env[n];
    }
  });
  afterEach(() => {
    for (const n of ENVIRONMENT_KEYS) {
      const v = saved.get(n);
      if (v === undefined) delete process.env[n];
      else process.env[n] = v;
    }
  });
}
