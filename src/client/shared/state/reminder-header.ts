import { volumeTitle } from '@/client/shared/data/link-labels';
import { formatName } from '@/client/shared/data/person-labels';
import type { AppState } from '@/client/shared/state';
import type { Reminder } from '@/common/types';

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
