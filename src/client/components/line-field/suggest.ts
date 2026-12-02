// The suggestions for the text of a line field. Each holds all of its words, in
// any case. They stay in the given order, with the most used first. A
// suggestion that is equal to the text is not included.
export function suggestionsFor(
  typed: string,
  choices: readonly string[],
  max: number
) {
  const words = typed
    .toLocaleLowerCase()
    .split(/[\s,]+/u)
    .filter(Boolean);
  if (words.length === 0) return [];
  const exact = typed.trim();
  const found: string[] = [];
  for (const choice of choices) {
    if (choice === exact) continue;
    const lower = choice.toLocaleLowerCase();
    if (!words.every((w) => lower.includes(w))) continue;
    found.push(choice);
    if (found.length === max) break;
  }
  return found;
}
