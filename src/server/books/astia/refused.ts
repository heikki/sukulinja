import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';

import { ASTIA_FAILED, AstiaError } from './astia';

// A failed request to Astia answers 502, with words that the Scan viewer can
// show. Any other error is a bug, and the function throws it again.
function refusedForAstia(err: unknown): never {
  if (err instanceof AstiaError) throw new Refusal(502, ASTIA_FAILED);
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- the error is thrown on as it was caught
  throw err;
}

function isLines(answer: unknown): answer is AsyncIterable<unknown> {
  return (
    typeof answer === 'object' &&
    answer !== null &&
    Symbol.asyncIterator in answer
  );
}

// Gives the lines after the first line comes. An Astia failure before the first
// line answers 502. After that, the lines started, so no refusal is possible.
async function firstLineRefused(lines: AsyncIterable<unknown>) {
  const each = lines[Symbol.asyncIterator]();
  const first = await each.next().catch(refusedForAstia);
  async function* all() {
    if (first.done === true) return;
    yield first.value;
    yield* { [Symbol.asyncIterator]: () => each };
  }
  return all();
}

// An Astia failure answers 502.
async function answerRefused(answer: unknown) {
  const out = await Promise.resolve(answer).catch(refusedForAstia);
  return isLines(out) ? await firstLineRefused(out) : out;
}

// Each handler of the table answers 502 when Astia fails during the answer. A
// streaming handler answers 502 only before its first line.
export function astiaRefused<T>(handlers: Handlers<T>): Handlers<T> {
  const each = handlers as Record<string, (...args: unknown[]) => unknown>;
  const wrapped = Object.fromEntries(
    Object.entries(each).map(([name, handle]) => [
      name,
      async (...args: unknown[]) => {
        try {
          return await answerRefused(handle(...args));
        } catch (err) {
          return refusedForAstia(err);
        }
      }
    ])
  );
  return wrapped as Handlers<T>;
}
