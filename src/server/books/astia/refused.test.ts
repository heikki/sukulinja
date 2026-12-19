// Tests that every handler in a table answers 502 when Astia fails during the
// answer. A streaming handler answers 502 only before its first line. Any other
// error of a handler is thrown again as it is.

import { expect, test } from 'bun:test';

import { Refusal } from '@/server/common/operations';
import type { Nothing, Operation } from '@/shared/operations/operation';

import { AstiaError } from './astia';
import { astiaRefused } from './refused';

// This test knows the operations of the table only by their types.
interface Table {
  later: Operation<Nothing, number, 'json'>;
  atOnce: Operation<Nothing, number, 'json'>;
  lines: Operation<{ n: number }, number, 'lines'>;
  cutOff: Operation<{ n: number }, number, 'lines'>;
  saved: Operation<{ n: number }, number, 'json'>;
}

// The error of the call. A Refusal gives its status.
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
  expect(await failure(async () => await handlers.later({}, signal))).toBe(502);
  expect(await failure(async () => await handlers.atOnce({}, signal))).toBe(
    502
  );
  expect(
    await failure(async () => await handlers.saved({ n: 1 }, signal))
  ).toBe(bug);
  expect(
    await failure(async () => await handlers.cutOff({ n: 7 }, signal))
  ).toBe(502);
  // After the first line, an Astia failure ends the lines with its own error.
  const lines: number[] = [];
  async function read() {
    for await (const line of await handlers.lines({ n: 7 }, signal)) {
      lines.push(line);
    }
  }
  expect(await failure(read)).toBeInstanceOf(AstiaError);
  expect(lines).toEqual([7]);
});
