// The archival code of a book ("I Ab:7"). Astia and SSHY both give it, but not
// for every book, and they write it in different ways.

// The Roman number can be missing, and then it is I. SSHY also writes "IA.b:12"
// for "I Ab:12". A range of codes ("I Aa:23-24") is more than one Volume.
const CODE =
  /^(?<part>[IVX]+)? ?(?<letter>[A-Z])\.?(?<small>[a-z]{0,2}) ?: ?(?<number>\d+)(?<suffix>[a-z]?)(?:-(?<last>\d+))?/u;

export interface Code {
  series: string;
  from: number;
  to: number;
  // "a" in "I Ea:1a".
  suffix: string;
}

// The archival code at the start of the text. The result is null when there is
// none.
export function codeOf(text: string): Code | null {
  const found = CODE.exec(text)?.groups;
  if (found === undefined) return null;
  const from = Number(found.number);
  return {
    series: `${found.part ?? 'I'}${found.letter!}${found.small!}`,
    from,
    to: found.last === undefined ? from : Number(found.last),
    suffix: found.suffix!
  };
}

// True when the code of the Volume is in the range of the code of the book.
export function holdsCode(book: Code, volume: Code) {
  return (
    book.series === volume.series &&
    book.suffix === volume.suffix &&
    book.from <= volume.from &&
    volume.to <= book.to
  );
}
