// A Photo with no person has no text.
export function peopleLine(n: number) {
  if (n === 0) return null;
  return n === 1 ? '1 person' : `${n} people`;
}

function photos(n: number) {
  return n === 1 ? '1 photo' : `${n} photos`;
}

// The foot of the Photos view: "12 photos · 3 with no one".
export function photosSummary(shown: ReadonlyArray<{ people: unknown[] }>) {
  const alone = shown.filter((p) => p.people.length === 0).length;
  const all = photos(shown.length);
  return alone === 0 ? all : `${all} · ${alone} with no one`;
}

// The words of the bar in the Choose mode.
export function chosenLine(n: number) {
  return n === 0 ? 'Choose photos' : `${photos(n)} chosen`;
}
