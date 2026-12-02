// The "Fits" lines of the Volume picker: each Expected entry of the Selected
// person in words, and the Volumes that it fits.

import type { BookSuggestion, LifeStage } from '@/common/types';

import { yearsText } from './helpers';

const STAGES: Record<LifeStage, string> = {
  birth: 'Baptism',
  childhood: 'Childhood',
  life: 'Life',
  marriage: 'Marriage',
  death: 'Burial'
};

export interface FitLine {
  // "Baptism 1796 · Pieksämäki": the expected entry, its years and the parish
  // of the nearest Volume. A "~" comes before a lifetime range that ends at the
  // last year of a Fact.
  why: string;
  suggestion: BookSuggestion;
  // The reason for no fit: the places of the search, or no known parish for the
  // places of the person. It is null when a Volume fits.
  none: string | null;
}

function noneWhy({ expected, parishes, volumes }: BookSuggestion) {
  if (volumes.length > 0) return null;
  if (parishes.length > 0) {
    return `None digitized in ${parishes.map((p) => p.parish).join(', ')}`;
  }
  const place = expected.places[0];
  return place === undefined
    ? 'No place to look in'
    : `No parish known for ${place}`;
}

export function fitLines(suggestions: BookSuggestion[]): FitLine[] {
  return suggestions.map((suggestion) => {
    const { expected, volumes } = suggestion;
    const years = `${expected.estimated ? '~' : ''}${yearsText(expected.years)}`;
    const nearest = volumes.find((v) => v.near) ?? volumes[0];
    const why = [`${STAGES[expected.of]} ${years}`, nearest?.parish]
      .filter((s) => s !== undefined)
      .join(' · ');
    return { why, suggestion, none: noneWhy(suggestion) };
  });
}
