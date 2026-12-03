import { volumeTitle } from '@/client/common/data/link-labels';
import { formatName } from '@/client/common/data/person-labels';
import type { AppState } from '@/client/common/state';
import type { Reminder } from '@/shared/types';

function nameOf(state: AppState, personId: number) {
  const person = state.tree.people.get().persons.get(personId);
  return person === undefined ? 'Someone' : formatName(person);
}

export function personHeader(state: AppState, personId: number) {
  return [nameOf(state, personId)];
}

export function imageHeader(at: { volume: string; image: number }) {
  return [`${volumeTitle(at.volume)} · Image ${at.image}`];
}

// A Reminder on nothing has none.
export function headerOf(state: AppState, reminder: Reminder) {
  const { on } = reminder;
  if (on === null) return [];
  if (on.kind === 'person') return personHeader(state, on.personId);
  const image = imageHeader(on);
  if (on.personId === null) return image;
  return [nameOf(state, on.personId), ...image];
}
