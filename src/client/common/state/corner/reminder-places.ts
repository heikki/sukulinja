import { volumeTitle } from '@/client/common/data/link-labels';
import { formatName } from '@/client/common/data/person-labels';
import type { Selected } from '@/client/common/state/people/selected';
import type { Tree } from '@/client/common/state/people/tree';
import type { Viewer } from '@/client/common/state/viewer';
import type { Reminder } from '@/shared/types';

import type { ReminderPlaces } from './reminders';

interface Persons {
  tree: Pick<Tree, 'people'>;
}

function nameOf(state: Persons, personId: number) {
  const person = state.tree.people.get().persons.get(personId);
  return person === undefined ? 'Someone' : formatName(person);
}

function personHeader(state: Persons, personId: number) {
  return [nameOf(state, personId)];
}

function imageHeader(at: { volume: string; image: number }) {
  return [`${volumeTitle(at.volume)} · Image ${at.image}`];
}

// The line of a Photo has its title. A Photo with no title is only "Photo".
export function photoHeader(title: string | null) {
  return title === null ? 'Photo' : `Photo · ${title}`;
}

// A Reminder on nothing has none.
export function headerOf(state: Persons, reminder: Reminder) {
  const { on } = reminder;
  if (on === null) return [];
  if (on.kind === 'person') return personHeader(state, on.personId);
  if (on.kind === 'photo') return [photoHeader(on.title)];
  const image = imageHeader(on);
  if (on.personId === null) return image;
  return [nameOf(state, on.personId), ...image];
}

// The places for a new Reminder: the selected person and the Image in the Scan
// viewer. The result is null when there are neither.
export function placesHere(
  state: Persons & {
    selected: Pick<Selected, 'id'>;
    viewer: Pick<Viewer, 'volume' | 'fileIdHere' | 'opened' | 'image'>;
  }
): Exclude<ReminderPlaces, { photo: unknown }> | null {
  const personId = state.selected.id.get();
  const person =
    personId === null
      ? null
      : { personId, header: personHeader(state, personId)[0] ?? '' };
  const volume = state.viewer.volume.get();
  const fileId = state.viewer.fileIdHere();
  const at =
    state.viewer.opened.get() === null || volume === null || fileId === null
      ? null
      : {
          volumeId: volume.id,
          volume: volume.label,
          image: state.viewer.image.get(),
          fileId
        };
  const image = at === null ? null : { at, header: imageHeader(at)[0] ?? '' };
  if (person === null && image === null) return null;
  return { person, image };
}
