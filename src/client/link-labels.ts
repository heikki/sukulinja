// The words of a Link, which the person panel and the Scan viewer share: its
// name, and the reason for a reference with no Link.

import type {
  BookKind,
  Certainty,
  CitedBook,
  LinkTarget,
  Unlinked
} from '@/common/types';

// Only a Link that needs a confirm gets a name, and a plural heading in the
// Scan viewer. A Link placed by hand is an Entry, the last step, so it has no
// name.
const CERTAINTY: Record<Certainty, { name: string; heading: string } | null> = {
  hand: null,
  match: { name: 'Match', heading: 'Matches' },
  estimated: { name: 'Estimate', heading: 'Estimates' }
};

// The name of the source of the location of a Link. The result is null for a
// Link placed by hand.
export function certaintyName(certainty: Certainty) {
  return CERTAINTY[certainty]?.name ?? null;
}

// The heading over the Links of a Certainty. The result is null for Links
// placed by hand, which come first with no heading.
export function certaintyHeading(certainty: Certainty) {
  return CERTAINTY[certainty]?.heading ?? null;
}

// The name of a Link: the name of its source, at any depth. The result is null
// for a Link placed by hand.
export function linkLabel(link: LinkTarget) {
  return certaintyName(link.certainty);
}

// The name of a Volume without the archive code ("I Aa:8"), because the name of
// the archive replaces it: "Pää- ja rippikirjat (1783-1790)".
export function volumeTitle(label: string) {
  return label.replace(/^[IVX]+\s+[A-Za-z]+:\s*\d+[a-z]?\s+/u, '');
}

// The reason that a reference has no Link. A search was not possible ("No
// scan"). Or the search in the books of the parish found nothing. Or Astia
// failed, and a later search can find it.
const UNLINKED: Record<Unlinked, { label: string; hint: string }> = {
  'unparsed': {
    label: 'No scan',
    hint: "The reference couldn't be read as parish, book and years."
  },
  'no-archive': {
    label: 'No scan',
    hint: "The app doesn't know which Astia archive holds this parish."
  },
  'no-volume': {
    label: 'Not found',
    hint: "The parish's books were found, but none for these years."
  },
  'not-digitized': {
    label: 'Not found',
    hint: "Its Volume isn't digitized in Astia."
  },
  'no-images': {
    label: 'Not found',
    hint: 'Astia lists the Volume but has no Images for it.'
  },
  'astia-error': {
    label: 'Astia error',
    hint: "Astia couldn't be reached or gave no answer. Open the person again to retry."
  }
};

export function unlinkedLabel(reason: Unlinked) {
  return UNLINKED[reason].label;
}

export function unlinkedHint(reason: Unlinked) {
  return UNLINKED[reason].hint;
}

// A kind of church book in a sentence: "Mikkeli has no baptism Volume".
const BOOK_NOUN: Record<BookKind, string> = {
  rippi: 'communion book',
  lasten: "children's book",
  kastetut: 'baptism',
  vihityt: 'marriage',
  haudatut: 'burial'
};

function yearsText({ from, to }: { from: number; to: number }) {
  return from === to ? `${from}` : `${from}–${to}`;
}

// The missing data for a reference after a search of the books of its parish.
// It names the parish, Book and years: "Mikkeli has no baptism Volume for
// 1779." Without them, it is the hint of the reason.
export function missingText(reason: Unlinked, cited: CitedBook | null) {
  if (cited === null) return unlinkedHint(reason);
  const { parish, kind, years } = cited;
  if (parish === null || kind === null || years === null) {
    return unlinkedHint(reason);
  }
  const noun = BOOK_NOUN[kind];
  const when = yearsText(years);
  if (reason === 'no-volume') {
    return `${parish} has no ${noun} Volume for ${when}.`;
  }
  if (reason === 'not-digitized') {
    return `${parish}'s ${noun} Volume for ${when} isn't digitized in Astia.`;
  }
  if (reason === 'no-images') {
    return `Astia has no Images of ${parish}'s ${noun} Volume for ${when}.`;
  }
  return unlinkedHint(reason);
}
