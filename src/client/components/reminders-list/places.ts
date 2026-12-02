import type { AppState } from '@/client/state';
import type { ReminderPlaces } from '@/client/state/reminders';

import { imageHeader, personHeader } from './header';

// The possible targets of a new Reminder: the Selected person, and the Image of
// the Scan viewer after Astia lists its file. The result is null when there are
// neither.
export function placesHere(state: AppState): ReminderPlaces | null {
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
