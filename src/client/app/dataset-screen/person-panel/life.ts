import { CROSS } from '@/client/shared/data/person-labels';
import { gedcomDate } from '@/common/dates';
import type { PersonRow } from '@/common/types';

// The birth and death, with the recorded precision, in the format of the chart
// cards.
//
// - "12.3.1894 – 4.5.1965".
// - "12.3.1894" for a living person.
// - "12.3.1894 – ✝" for a death without a date.
// - "– 1965" without a birth.
// - "Deceased" with neither.
export function lifeText(p: PersonRow) {
  const born = p.birth_date === null ? '' : gedcomDate(p.birth_date);
  const died = p.death_date === null ? '' : gedcomDate(p.death_date);
  if (!p.died && died === '') return born;
  if (died !== '') return `${born} – ${died}`.trim();
  return born === '' ? 'Deceased' : `${born} – ${CROSS}`;
}
