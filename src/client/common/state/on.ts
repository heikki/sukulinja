// The target is a person, a Citation of a person, an Image, or a Photo for a
// Change.

import { volumeTitle } from '@/client/common/data/link-labels';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import type { AppState } from '@/client/common/state';
import type { ChangeOn, On, PersonRow } from '@/shared/types';

// A person by name with their years, because names repeat in a family.
export function personLabel(persons: Map<number, PersonRow>, id: number) {
  const person = persons.get(id);
  if (person === undefined) return 'Someone';
  const dates = formatDates(person);
  const name = formatName(person);
  return dates === '' ? name : `${name} (${dates})`;
}

export function imageLabel(volume: string, image: number) {
  return `${volumeTitle(volume)}, Image ${image}`;
}

export function onLabel(on: On, persons: Map<number, PersonRow>) {
  if (on.kind === 'person') return personLabel(persons, on.personId);
  if (on.kind === 'citation') {
    const source = on.reference ?? on.source ?? 'their Citation';
    return `${personLabel(persons, on.personId)} — ${source}`;
  }
  return imageLabel(on.volume, on.image);
}

// True when the target is an Image from an earlier filming. The app cannot go
// there.
export function isStale(on: ChangeOn) {
  return on.kind === 'image' && on.stale;
}

// Selects the person, if any, and opens the Photo. The viewer steps through the
// Photos of the person when they are in it, else through all Photos. A Photo
// that is gone or cannot be read stays closed.
async function openPhotoOf(
  state: AppState,
  personId: number | null,
  id: number
) {
  if (personId !== null) state.chart.select(personId);
  const photos = await state.api.photos().catch(() => null);
  const photo = photos?.find((p) => p.id === id);
  if (photo === undefined) return;
  const theirs =
    personId !== null && photo.people.some((p) => p.personId === personId);
  state.chart.openPhoto(photo, theirs ? 'person' : 'all');
}

// It selects its person, if any. For a Citation, it opens its source in the Scan viewer
// after the Links of the person come. For a Photo, it opens the Photo viewer.
// For an Image, it opens the Scan viewer at the Image. For a stale Image, it
// does nothing.
export function goTo(state: AppState, on: ChangeOn) {
  if (on.kind === 'photo') {
    void openPhotoOf(state, on.personId, on.photoId);
    return;
  }
  if (on.kind === 'image') {
    if (on.stale) return;
    const { volumeId, volume, image } = on;
    state.viewer.openImage({ volumeId, volume, image });
    return;
  }
  if (on.kind === 'citation') {
    state.chart.toCitation(on.personId, on.citationId);
  } else state.chart.select(on.personId);
}
