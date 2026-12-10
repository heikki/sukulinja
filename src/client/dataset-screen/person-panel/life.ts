import { html } from 'lit';

import { CROSS } from '@/client/common/data/person-labels';
import { gedcomDate } from '@/shared/dates';
import type { PersonRow } from '@/shared/types';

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

// The cross at the end is one size larger. The styles of the parent give the
// size to the `cross` class.
export function crossed(life: string) {
  if (!life.endsWith(CROSS)) return life;
  return html`${life.slice(0, -CROSS.length)}<span class="cross"
      >${CROSS}</span
    >`;
}
