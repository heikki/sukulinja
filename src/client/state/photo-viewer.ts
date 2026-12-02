import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import type { Box, PhotoRow } from '@/common/types';

import type { Photos } from './photos';
import type { Readable, Selected } from './selected';

// A Tag during placement: its person, and its current Box during the drag.
// `moving` is true for an edit of their Tag, not a new Tag.
export interface PendingTag {
  personId: number;
  box: Box;
  moving: boolean;
}

// The origin of an open Photo, which sets the Photos for the steps. From the
// panel, the steps go through the Photos of the Selected person. From the
// Photos view, they go through all Photos.
export type PhotosFrom = 'person' | 'all';

// The view of the Photo viewer: a Photo of the Selected person, or any Photo
// from the Photos view, with no person. As the Scan viewer, it belongs to the
// Selected person (ADR-0011). A selection of a person in the Photo keeps it
// open, because the Photo is also theirs. Any other selection closes it.
//
// People get Tags in it (ADR-0017, ADR-0020). A person places a Tag, then saves
// or drops it. A removal of a Tag asks first. The portrait choice for a Tag
// saves immediately. A delete of the Photo also asks first. Then the viewer
// shows the next Photo, else the Photo before, else it closes.
export interface PhotoViewer {
  // The shown Photo. It is null while the viewer is closed.
  opened: Readable<PhotoRow | null>;
  open: (photo: PhotoRow, from?: PhotosFrom) => void;
  // The Photos for the steps, in the order of their list.
  among: () => PhotoRow[];
  // Moves to the Photo before or after. It does nothing while a Tag is pending
  // or waits for its removal.
  step: (by: 1 | -1) => void;
  close: () => void;
  // The chart calls this after the selection of `id`.
  selected: (id: number) => void;

  // The pending Tag, if any.
  pending: Readable<PendingTag | null>;
  // The person of the Tag that waits for its removal, until a confirm or
  // cancel.
  removing: Readable<number | null>;
  // True while the shown Photo waits for its delete, until a confirm or cancel.
  deleting: Readable<boolean>;
  // Starts a pending new Tag for the person at `box`.
  tagFor: (personId: number, box: Box) => void;
  // Starts a pending move of the Tag of the person.
  edit: (personId: number) => void;
  // Sets the Box of the pending Tag during the drag.
  setBox: (box: Box) => void;
  // Asks for the removal of the Tag of the person.
  untag: (personId: number) => void;
  // Asks for the delete of the shown Photo. It does nothing while a Tag is
  // pending.
  askDelete: () => void;
  // Drops the pending Tag, or the requested removal or delete.
  cancel: () => void;
  // Saves the pending Tag, removes the requested Tag, or deletes the Photo. It
  // throws ApiError for a refusal.
  save: () => Promise<void>;
  // Makes the shown Photo the portrait of the person, cropped to the Box of
  // their Tag.
  choosePortrait: (personId: number) => Promise<void>;
  // The reason for the refusal of the portrait choice, until the next action.
  refused: Readable<string | null>;
}

export function openPhotoViewer(
  api: DatasetApi,
  selected: Selected,
  // Reads again after a save or removal of a Tag.
  photos: Photos,
  // Gets a call after a save or removal of a Tag, a portrait choice, or a
  // delete of a Photo of the person, because these can change the portrait of
  // the person.
  { tagged = () => undefined }: { tagged?: (personId: number) => void } = {}
): PhotoViewer {
  const opened = signal<PhotoRow | null>(null);
  const pending = signal<PendingTag | null>(null);
  const removing = signal<number | null>(null);
  const deleting = signal(false);
  const from = signal<PhotosFrom>('person');
  const refused = signal<string | null>(null);

  function among() {
    if (from.get() === 'person') return selected.details.get()?.photos ?? [];
    const all = photos.all.get();
    return Array.isArray(all) ? all : [];
  }

  function show(photo: PhotoRow | null) {
    pending.set(null);
    removing.set(null);
    deleting.set(false);
    refused.set(null);
    opened.set(photo);
  }

  function close() {
    show(null);
  }

  function tagOf(personId: number) {
    return opened
      .get()
      ?.people.find((p) => p.personId === personId && p.box !== null);
  }

  // Reads the Photos of the Selected person and all Photos again, because the
  // portrait of the person can have changed.
  function reread(personIds: number[]) {
    for (const id of personIds) tagged(id);
    void selected.refresh();
    photos.refresh();
  }

  // Shows the Photo after the save, if it is still the shown Photo.
  function saved(photo: PhotoRow, personId: number) {
    if (opened.get()?.id === photo.id) show(photo);
    reread([personId]);
  }

  // Deletes the Photo and shows the next Photo in its place.
  async function remove(photo: PhotoRow) {
    const list = among();
    const at = list.findIndex((p) => p.id === photo.id);
    const next = at === -1 ? null : (list[at + 1] ?? list[at - 1] ?? null);
    await api.deletePhoto({ photoId: photo.id });
    if (opened.get()?.id === photo.id) show(next);
    reread(photo.people.map((p) => p.personId));
  }

  return {
    opened,
    open(photo, at = 'person') {
      from.set(at);
      show(photo);
    },
    among,
    step(by) {
      if (pending.get() !== null || removing.get() !== null) return;
      if (deleting.get()) return;
      const shown = opened.get();
      const list = among();
      const at = list.findIndex((p) => p.id === shown?.id);
      const next = at === -1 ? undefined : list[at + by];
      if (next !== undefined) show(next);
    },
    close,
    selected(id) {
      const shown = opened.get();
      if (shown?.people.some((p) => p.personId === id) !== true) close();
    },

    pending,
    removing,
    deleting,
    tagFor(personId, box) {
      removing.set(null);
      deleting.set(false);
      refused.set(null);
      pending.set({ personId, box, moving: false });
    },
    edit(personId) {
      const box = opened
        .get()
        ?.people.find((p) => p.personId === personId)?.box;
      if (box === undefined || box === null) return;
      removing.set(null);
      deleting.set(false);
      refused.set(null);
      pending.set({ personId, box, moving: true });
    },
    setBox(box) {
      const was = pending.get();
      if (was !== null) pending.set({ ...was, box });
    },
    untag(personId) {
      if (tagOf(personId) === undefined) return;
      pending.set(null);
      deleting.set(false);
      refused.set(null);
      removing.set(personId);
    },
    askDelete() {
      if (opened.get() === null || pending.get() !== null) return;
      removing.set(null);
      refused.set(null);
      deleting.set(true);
    },
    cancel() {
      pending.set(null);
      removing.set(null);
      deleting.set(false);
      refused.set(null);
    },
    async save() {
      const photo = opened.get();
      if (photo === null) return;
      const tag = pending.get();
      const gone = removing.get();
      if (tag !== null) {
        saved(
          await api.tag({
            photoId: photo.id,
            personId: tag.personId,
            box: tag.box
          }),
          tag.personId
        );
      } else if (gone !== null) {
        saved(await api.untag({ photoId: photo.id, personId: gone }), gone);
      } else if (deleting.get()) {
        await remove(photo);
      }
    },
    async choosePortrait(personId) {
      const photo = opened.get();
      if (photo === null || tagOf(personId) === undefined) return;
      refused.set(null);
      try {
        saved(
          await api.choosePortrait({ photoId: photo.id, personId }),
          personId
        );
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        refused.set(err.message);
      }
    },
    refused
  };
}
