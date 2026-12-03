import type { AppState } from '@/client/common/state';

import { imageHeader, personHeader } from './reminder-header';
import type { ReminderPlaces } from './reminders';

// The result is null when there are neither.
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
