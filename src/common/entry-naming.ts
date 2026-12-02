// The rule for the people that an Entry can name (ADR-0026). The server refuses
// an Entry with this rule. The Entry pane offers people with the same rule.
// Thus the two cannot become different.

import { eventRoles } from '@/common/entry-events';
import type { EntryEvent } from '@/common/entry-events';
import type { InEntry } from '@/common/operations';
import type { VolumeCitation } from '@/common/types';

export const ALREADY_LINKED = 'Their Citations already link this Image.';

// The people with Citations that link to the Image by hand, by Match or by
// Estimate. The people of the Entry `except` are not in the result. No entry
// gets a second Citation for these people.
export function citingImage(
  rows: VolumeCitation[],
  image: number,
  except: number | null = null
) {
  return new Set(
    rows
      .filter((r) => except === null || r.citation.entryId !== except)
      .filter((r) => 'image' in r.link && r.link.image === image)
      .map((r) => r.personId)
  );
}

// The people that an entry on the Image cannot name, because they cite the
// Image already (citingImage). The people of the edited Entry and of the placed
// record are not in the result, because their Citations join the entry.
export function citingHere(
  rows: VolumeCitation[],
  image: number,
  { editing = null, joining = null }: Entering = {}
) {
  const others = rows.filter((r) => r.citation.recordKey !== joining);
  return citingImage(others, image, editing);
}

// The edited Entry (`editing`), or the recordKey of the record that the entry
// places (`joining`).
export interface Entering {
  editing?: number | null;
  joining?: string | null;
}

// The reason why an Entry of the Event cannot name the people (ADR-0033). The
// other Citations of the Image do not matter here. The reasons are: no person,
// no Event, a Role that is not a Role of the Event, a person named two times,
// or more than one person in an Entry with no Roles. An Entry from before this
// rule (`before`, by person) keeps its people, but takes no new people. The
// result is null when the Entry can name the people.
export function namingRefusal(
  event: EntryEvent | null,
  people: InEntry[],
  before: number[] = []
) {
  if (people.length === 0) return 'Name someone in it.';
  if (event === null) return 'Choose what kind of entry it is.';
  const roles = eventRoles(event).map((r) => r.role);
  if (people.some((p) => p.role !== null && !roles.includes(p.role))) {
    return "That isn't a Role in this kind of entry.";
  }
  const named = new Set(people.map((p) => p.personId));
  if (named.size < people.length) return 'Someone is named twice.';
  const added = people.filter((p) => !before.includes(p.personId));
  if (roles.length === 0 && people.length > 1 && added.length > 0) {
    return 'This kind of entry names one person.';
  }
  return null;
}
