// Every handler in a table is refused (502) when Astia fails while it
// answers. A handler that streams is refused only before its first line.
// Anything else a handler throws is thrown on as it is.

import { expect, test } from 'bun:test';

import type { Nothing, Operation } from '@/common/operations/operation';

import { Refusal } from '../operations';
import { AstiaError } from './astia/astia';
import { astiaRefused } from './operations';

// The table's operations are known here only by their types.
interface Table {
  later: Operation<Nothing, number, 'json'>;
  atOnce: Operation<Nothing, number, 'json'>;
  lines: Operation<{ n: number }, number, 'lines'>;
  cutOff: Operation<{ n: number }, number, 'lines'>;
  saved: Operation<{ n: number }, number, 'json'>;
}

// Says what the call failed with. A Refusal gives its status.
async function failure(call: () => unknown) {
  try {
    await call();
    return 'answered';
  } catch (err) {
    return err instanceof Refusal ? err.status : err;
  }
}

test('Astia failing is refused, whether the handler throws at once, later, or before its first line', async () => {
  const bug = new Error('bug');
  const handlers = astiaRefused<Table>({
    later: async () => await Promise.reject(new AstiaError('down')),
    atOnce: () => {
      throw new AstiaError('down');
    },
    async *lines({ n }) {
      yield await Promise.resolve(n);
      throw new AstiaError('down');
    },
    async *cutOff({ n }) {
      if (n > 0) throw new AstiaError('down');
      yield await Promise.resolve(n);
    },
    saved: async () => await Promise.reject(bug)
  });
  const signal = new AbortController().signal;
  expect(await failure(() => handlers.later({}, signal))).toBe(502);
  expect(await failure(() => handlers.atOnce({}, signal))).toBe(502);
  expect(await failure(() => handlers.saved({ n: 1 }, signal))).toBe(bug);
  expect(await failure(() => handlers.cutOff({ n: 7 }, signal))).toBe(502);
  // Once a line has come, Astia failing ends the lines with its own error.
  const lines: number[] = [];
  async function read() {
    for await (const line of await handlers.lines({ n: 7 }, signal)) {
      lines.push(line);
    }
  }
  expect(await failure(read)).toBeInstanceOf(AstiaError);
  expect(lines).toEqual([7]);
});
