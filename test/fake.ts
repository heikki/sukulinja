/* eslint-disable @typescript-eslint/no-unsafe-type-assertion -- this file is the one fake boundary of the tests */

// The tests have no DOM, and some tests give a part of a large type. A fake
// has only the fields that the code under test reads. TypeScript checks the
// types of those fields.
export function fake<T>(value: Partial<NoInfer<T>>): T {
  return value as T;
}
