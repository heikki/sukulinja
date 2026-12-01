// Every handler in a table is refused (502) when Astia fails while it
// answers. Anything else it throws is thrown on as it is.

import { expect, test } from 'bun:test';

import type { Nothing, Operation } from '@/common/operations/operation';

import { Refusal } from '../operations';
import { AstiaError } from './astia/astia';
import { astiaRefused } from './operations';

// A table of four operations, by their types.
interface Table {
  later: Operation<Nothing, number, 'json'>;
  atOnce: Operation<Nothing, number, 'json'>;
  lines: Operation<{ n: number }, number, 'lines'>;
  saved: Operation<{ n: number }, number, 'json'>;
}

// What the call failed with. A Refusal gives its status.
async function failure(call: () => unknown) {
  try {
    await call();
    return 'answered';
  } catch (err) {
    return err instanceof Refusal ? err.status : err;
  }
}

test('Astia failing is refused, whether the handler throws at once or later', async () => {
  const bug = new Error('bug');
  const handlers = astiaRefused<Table>({
    later: async () => await Promise.reject(new AstiaError('down')),
    atOnce: () => {
      throw new AstiaError('down');
    },
    async *lines({ n }) {
      yield await Promise.resolve(n);
    },
    saved: async () => await Promise.reject(bug)
  });
  const signal = new AbortController().signal;
  expect(await failure(() => handlers.later({}, signal))).toBe(502);
  expect(await failure(() => handlers.atOnce({}, signal))).toBe(502);
  expect(await failure(() => handlers.saved({ n: 1 }, signal))).toBe(bug);
  const lines = [];
  for await (const line of await handlers.lines({ n: 7 }, signal)) {
    lines.push(line);
  }
  expect(lines).toEqual([7]);
});
