import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { Readable } from '@/client/common/state/store';
import { indexAfter } from '@/client/common/ui/step-keys';
import type { Move } from '@/client/common/ui/step-keys';
import type { Box, PhotoRow } from '@/shared/types';

import type { Photos } from '.';

// `moving` is true for an edit of their Tag, not a new Tag.
export interface PendingTag {
  personId: number;
  box: Box;
  moving: boolean;
}

// From the panel, the steps go through the Photos of the Selected person. From
// the Photos view, they go through all Photos.
export type PhotosFrom = 'person' | 'all';

// A move of a Photo viewer step. 'up' and 'down' move one row of the grid of
// the Photos, in the Photos view or in the person panel.
export type PhotoMove = Move | 'up' | 'down';

// The pointer is on the tile of this Photo in the panel of this person.
export interface PointedTile {
  photoId: number;
  personId: number;
}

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
  opened: Readable<PhotoRow | null>;
  open: (photo: PhotoRow, from?: PhotosFrom) => void;
  among: () => PhotoRow[];
  // Moves one or ten Photos back or forward, or to the first or last Photo. A
  // move of more than one Photo stops at either end. It does nothing while a
  // Tag is pending or waits for its removal.
  //
  // 'up' and 'down' move one row of the grid that the steps go through. With
  // no grid on the page, they move one Photo.
  step: (move: PhotoMove) => void;
  // The Photos view and the person panel tell the viewer the number of
  // columns in their grids. The count is null when the grid closes.
  setColumns: (grid: PhotosFrom, count: number | null) => void;
  close: () => void;
  selected: (id: number) => void;

  pending: Readable<PendingTag | null>;
  removing: Readable<number | null>;
  deleting: Readable<boolean>;
  tagFor: (personId: number, box: Box) => void;
  edit: (personId: number) => void;
  setBox: (box: Box) => void;
  untag: (personId: number) => void;
  // Asks for the delete of the shown Photo. It does nothing while a Tag is
  // pending.
  askDelete: () => void;
  cancel: () => void;
  // Saves the pending Tag, removes the requested Tag, or deletes the Photo. It
  // throws ApiError for a refusal.
  save: () => Promise<void>;
  choosePortrait: (personId: number) => Promise<void>;
  // Gives the shown Photo the Origin of this title, or none for null
  // (ADR-0044). It throws ApiError for a refusal.
  setOrigin: (origin: string | null) => Promise<void>;
  // Gives the shown Photo its title and description, or none for null
  // (ADR-0045). It throws ApiError for a refusal.
  describe: (texts: {
    title: string | null;
    description: string | null;
  }) => Promise<void>;
  // Shows the new state of the shown Photo, when it is one of these, after a
  // change from another place.
  changed: (photos: PhotoRow[]) => void;
  refused: Readable<string | null>;

  // The panel tells the viewer about the tile under the pointer, or null when
  // the pointer leaves it.
  pointTile: (tile: PointedTile | null) => void;
  // The person whose Tag shows because the pointer is on the tile of the shown
  // Photo. It is null for the tile of another Photo, or for no Tag. It is also
  // null after the selection of another person, because a removed tile sends
  // no pointerleave.
  pointed: () => number | null;
}

export function openPhotoViewer(
  api: DatasetApi,
  selected: Selected,
  photos: Photos
): PhotoViewer {
  const opened = signal<PhotoRow | null>(null);
  const pending = signal<PendingTag | null>(null);
  const removing = signal<number | null>(null);
  const deleting = signal(false);
  const from = signal<PhotosFrom>('person');
  const refused = signal<string | null>(null);
  const tile = signal<PointedTile | null>(null);
  const columns: Record<PhotosFrom, number | null> = {
    person: null,
    all: null
  };

  function among() {
    if (from.get() === 'person') return selected.details.get()?.photos ?? [];
    // A Photo that left the filter, for example by a new Origin, steps
    // through all Photos.
    const shown = photos.shown();
    const id = opened.get()?.id;
    if (shown.some((p) => p.id === id)) return shown;
    const all = photos.all.get();
    return Array.isArray(all) ? all : [];
  }

  // A move of rows as a move of Photos.
  function numbered(move: PhotoMove) {
    if (move !== 'up' && move !== 'down') return move;
    const row = columns[from.get()] ?? 1;
    return move === 'up' ? -row : row;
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

  function pointed() {
    const at = tile.get();
    if (at === null || opened.get()?.id !== at.photoId) return null;
    if (selected.id.get() !== at.personId) return null;
    return tagOf(at.personId) === undefined ? null : at.personId;
  }

  function saved(photo: PhotoRow) {
    if (opened.get()?.id === photo.id) show(photo);
  }

  async function remove(photo: PhotoRow) {
    const list = among();
    const at = list.findIndex((p) => p.id === photo.id);
    const next = at === -1 ? null : (list[at + 1] ?? list[at - 1] ?? null);
    await api.deletePhoto({ photoId: photo.id });
    if (opened.get()?.id === photo.id) show(next);
  }

  return {
    opened,
    changed(rows) {
      for (const p of rows) saved(p);
    },
    open(photo, at = 'person') {
      from.set(at);
      show(photo);
    },
    among,
    step(move) {
      if (pending.get() !== null || removing.get() !== null) return;
      if (deleting.get()) return;
      const shown = opened.get();
      const list = among();
      const at = list.findIndex((p) => p.id === shown?.id);
      if (at === -1) return;
      const to = indexAfter(numbered(move), at, list.length);
      if (to !== null) show(list[to]!);
    },
    setColumns(grid, count) {
      columns[grid] = count;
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
          })
        );
      } else if (gone !== null) {
        saved(await api.untag({ photoId: photo.id, personId: gone }));
      } else if (deleting.get()) {
        await remove(photo);
      }
    },
    async choosePortrait(personId) {
      const photo = opened.get();
      if (photo === null || tagOf(personId) === undefined) return;
      refused.set(null);
      try {
        saved(await api.choosePortrait({ photoId: photo.id, personId }));
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        refused.set(err.message);
      }
    },
    async setOrigin(origin) {
      const photo = opened.get();
      if (photo === null) return;
      const [changed] = await api.setOrigin({ photoIds: [photo.id], origin });
      if (changed !== undefined) saved(changed);
    },
    async describe(texts) {
      const photo = opened.get();
      if (photo === null) return;
      saved(await api.describePhoto({ photoId: photo.id, ...texts }));
    },
    refused,
    pointTile(at) {
      tile.set(at);
    },
    pointed
  };
}
