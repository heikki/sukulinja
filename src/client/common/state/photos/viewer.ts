import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { Readable } from '@/client/common/state/store';
import { indexAfter } from '@/client/common/ui/step-keys';
import type { Move } from '@/client/common/ui/step-keys';
import type {
  Box,
  PhotoMatch,
  PhotoRow,
  TypedPhotoDetails
} from '@/shared/types';

import { describePhoto } from '.';
import type { Photos } from '.';

// `moving` is true for an edit of their Tag, not a new Tag.
export interface PendingTag {
  personId: number;
  box: Box;
  moving: boolean;
}

// A new version of the shown Photo (ADR-0048). The app first compares the file
// with the Photo (`comparing`, the name of the file). A sure match replaces the
// file at once. Any other match waits for the person to look at the Boxes on
// the new version. `refused` is the reason for a refused comparison or
// replace.
export type NewVersion =
  { comparing: string } | { match: PhotoMatch } | { refused: string };

// From the panel, the steps go through the Photos of the Selected person. From
// the Photos view, they go through all Photos.
export type PhotosFrom = 'person' | 'all';

// A move of a Photo viewer step. 'up' and 'down' move one row of the grid of
// the Photos, in the Photos view or in the person panel.
export type PhotoMove = Move | 'up' | 'down';

// The view of the Photo viewer: a Photo of the Selected person, or any Photo
// from the Photos view, with no person. As the Scan viewer, it belongs to the
// Selected person (ADR-0011). A selection of a person in the Photo keeps it
// open, because the Photo is also theirs. Any other selection closes it.
//
// People get Tags in it (ADR-0017, ADR-0020). A person places a Tag, then saves
// or drops it. A removal of a Tag asks first. The portrait choice for a Tag
// saves immediately. The add and the removal of a related person, with no
// Box, also save immediately. A delete of the Photo also asks first. Then the viewer
// shows the next Photo, else the Photo before, else it closes. A new version of
// the Photo asks first only when the app is not sure of its match.
export interface PhotoViewer {
  opened: Readable<PhotoRow | null>;
  // A new open of the shown Photo only changes the list of the steps. So it
  // keeps a pending Tag.
  open: (photo: PhotoRow, from?: PhotosFrom) => void;
  among: () => PhotoRow[];
  // Moves one or ten Photos back or forward, or to the first or last Photo. A
  // move of more than one Photo stops at either end. It does nothing while a
  // Tag is pending or waits for its removal, or a new version waits.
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
  // A new version that waits stops the Tags, the delete and the writes, until
  // its Replace or Cancel.
  tagFor: (personId: number, box: Box) => void;
  edit: (personId: number) => void;
  setBox: (box: Box) => void;
  untag: (personId: number) => void;
  // Asks for the delete of the shown Photo. It does nothing while a Tag is
  // pending.
  askDelete: () => void;
  cancel: () => void;
  // Saves the pending Tag, removes the requested Tag, deletes the Photo, or
  // replaces it with its new version. It throws ApiError for a refusal, except
  // for the replace, which shows its refusal in `version`.
  save: () => Promise<void>;
  choosePortrait: (personId: number) => Promise<void>;
  // Links the person to the shown Photo with no Box, or removes that link
  // (ADR-0046). Each saves immediately. A refusal shows in `refused`. While a
  // Tag is pending, each does nothing.
  relate: (personId: number) => Promise<void>;
  unrelate: (personId: number) => Promise<void>;
  // Gives the shown Photo the Origin of this title, or none for null
  // (ADR-0044). It throws ApiError for a refusal.
  setOrigin: (origin: string | null) => Promise<void>;
  // Gives the shown Photo its details (ADR-0045, ADR-0047), and its Origin
  // when that changed. It throws ApiError for a refusal.
  describe: (details: TypedPhotoDetails) => Promise<void>;
  // The new version of the shown Photo, or null.
  version: Readable<NewVersion | null>;
  // Compares the file with the shown Photo, and replaces the file of the
  // Photo when the match is sure. Else `save` replaces it, after the person
  // looks. It does nothing while a Tag is pending.
  replaceWith: (file: File) => Promise<void>;
  // Shows the new state of the shown Photo, when it is one of these, after a
  // change from another place.
  changed: (photos: PhotoRow[]) => void;
  refused: Readable<string | null>;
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
  const version = signal<NewVersion | null>(null);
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
    version.set(null);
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

  function saved(photo: PhotoRow) {
    if (opened.get()?.id === photo.id) show(photo);
  }

  // Runs a write on the shown Photo, and shows the new Photo or the refusal.
  // It does nothing while a new version waits.
  async function write(run: (photoId: number) => Promise<PhotoRow>) {
    const photo = opened.get();
    if (photo === null || version.get() !== null) return;
    refused.set(null);
    try {
      saved(await run(photo.id));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      refused.set(err.message);
    }
  }

  // A refusal shows in the version.
  async function replace(photoId: number, match: PhotoMatch) {
    const { path, name, fit } = match;
    try {
      saved(await api.replacePhoto({ photoId, path, name, fit }));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (opened.get()?.id === photoId) version.set({ refused: err.message });
    }
  }

  // The match, or null after a refusal. `asking` is the state of this
  // comparison. A refusal shows only while that state is still the version.
  async function matched(
    photoId: number,
    file: File,
    asking: NewVersion
  ): Promise<PhotoMatch | null> {
    try {
      return await api.matchPhoto(photoId, file);
    } catch (err) {
      const why = err instanceof ApiError ? err.message : String(err);
      if (version.get() === asking) version.set({ refused: why });
      if (!(err instanceof ApiError)) throw err;
      return null;
    }
  }

  // Only the answer to the last comparison counts. A Cancel, another Photo or
  // another file makes a new version, so an older answer finds another state.
  async function compare(photoId: number, file: File) {
    const asking: NewVersion = { comparing: file.name };
    version.set(asking);
    const match = await matched(photoId, file, asking);
    if (match === null || version.get() !== asking) return;
    if (match.match === 'sure') await replace(photoId, match);
    else version.set({ match });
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
      if (opened.get()?.id === photo.id) opened.set(photo);
      else show(photo);
    },
    among,
    step(move) {
      if (pending.get() !== null || removing.get() !== null) return;
      if (deleting.get() || version.get() !== null) return;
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
      if (version.get() !== null) return;
      removing.set(null);
      deleting.set(false);
      refused.set(null);
      pending.set({ personId, box, moving: false });
    },
    edit(personId) {
      const box = opened
        .get()
        ?.people.find((p) => p.personId === personId)?.box;
      if (box === undefined || box === null || version.get() !== null) return;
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
      if (tagOf(personId) === undefined || version.get() !== null) return;
      pending.set(null);
      deleting.set(false);
      refused.set(null);
      removing.set(personId);
    },
    askDelete() {
      if (opened.get() === null || pending.get() !== null) return;
      if (version.get() !== null) return;
      removing.set(null);
      refused.set(null);
      deleting.set(true);
    },
    cancel() {
      pending.set(null);
      removing.set(null);
      deleting.set(false);
      refused.set(null);
      version.set(null);
    },
    async save() {
      const photo = opened.get();
      if (photo === null) return;
      const tag = pending.get();
      const gone = removing.get();
      const shown = version.get();
      if (shown !== null && 'match' in shown) {
        await replace(photo.id, shown.match);
      } else if (tag !== null) {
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
      if (tagOf(personId) === undefined) return;
      await write((photoId) => api.choosePortrait({ photoId, personId }));
    },
    async relate(personId) {
      if (pending.get() !== null) return;
      await write((photoId) => api.relate({ photoId, personId }));
    },
    async unrelate(personId) {
      if (pending.get() !== null) return;
      await write((photoId) => api.unrelate({ photoId, personId }));
    },
    async setOrigin(origin) {
      const photo = opened.get();
      if (photo === null) return;
      const [changed] = await api.setOrigin({ photoIds: [photo.id], origin });
      if (changed !== undefined) saved(changed);
    },
    version,
    async replaceWith(file) {
      const photo = opened.get();
      if (photo === null || pending.get() !== null) return;
      removing.set(null);
      deleting.set(false);
      refused.set(null);
      await compare(photo.id, file);
    },
    async describe(details) {
      const photo = opened.get();
      if (photo === null) return;
      await describePhoto(api, photo.id, details, saved);
    },
    refused
  };
}
