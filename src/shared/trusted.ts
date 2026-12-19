/* eslint-disable @typescript-eslint/no-unsafe-type-assertion, @typescript-eslint/no-unnecessary-type-parameters -- this file is the one trusted boundary of the app */

// The server and the client write JSON for each other. The app also reads the
// files that it writes. The types of that JSON are the contract between the
// parts of the app. The answers of Astia and of Claude also come through here,
// and their types give the fields that the code uses. Electrobun gives its
// events to the app in the same way. Tests also use this function to give a
// value that breaks the type on purpose.
// This is the one place that takes JSON on trust.
export function trusted<T>(value: unknown): T {
  return value as T;
}
