// The Generations of the viewer (the Generation limit of the chart). It is a
// preference, not view state, so it is not in the URL (ADR-0004). Each choice
// in Settings updates it. A cookie keeps it, for the reason in appearance.ts.

const DEFAULT_GENERATIONS = 2;
export const MAX_GENERATIONS = 5;

const COOKIE = 'sl-generations';
const YEAR_S = 365 * 24 * 60 * 60;

export function preferredGenerations() {
  const prefix = `${COOKIE}=`;
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_GENERATIONS
    ? n
    : DEFAULT_GENERATIONS;
}

export function setPreferredGenerations(n: number) {
  document.cookie =
    n === DEFAULT_GENERATIONS
      ? `${COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${COOKIE}=${n}; path=/; max-age=${YEAR_S}; samesite=lax`;
}
