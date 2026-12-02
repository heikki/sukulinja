// The number of people with a link or a Tag on a Photo, under its thumbnail. A
// Photo with no person has no text.
export function peopleLine(n: number) {
  if (n === 0) return null;
  return n === 1 ? '1 person' : `${n} people`;
}
