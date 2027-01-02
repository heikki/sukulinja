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

// Each of these writes saves at once. A refusal names its write.
export type PhotoAction = 'portrait' | 'relate' | 'unrelate';

// The mode tells the one thing that the Photo viewer does now. Null tells that
// it does nothing.
//
// - `tagging`: a Tag waits for its save or discard.
// - `removing`: the removal of the Tag of this person waits for a confirm.
// - `deleting`: the delete of the Photo waits for a confirm.
// - `describing`: the form with the details of the Photo is open.
// - `version`: a new version of the Photo waits (ADR-0048).
// - `refused`: the app refused a write that saves at once.
export type PhotoMode =
  | { kind: 'tagging'; tag: PendingTag }
  | { kind: 'removing'; personId: number }
  | { kind: 'deleting' }
  | { kind: 'describing' }
  | { kind: 'version'; version: NewVersion }
  | { kind: 'refused'; action: PhotoAction; reason: string };

// A busy viewer starts no other Tag, step, delete or write. A refusal does not
// make it busy, because the next action replaces the refusal.
export function busy(mode: PhotoMode | null) {
  return mode !== null && mode.kind !== 'refused';
}

// From the panel, the steps go through the Photos of the Selected person. From
// the Photos view, they go through all Photos.
export type PhotosFrom = 'person' | 'all';

// A list of Photos for the steps. `source` names the filter or the person that
// gives the list.
interface StepList {
  source: string;
  photos: PhotoRow[];
}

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
  // The Photos that the steps go through. The shown Photo stays among them after
  // a write takes it out of their list.
  among: () => PhotoRow[];
  // Moves one or ten Photos back or forward, or to the first or last Photo. A
  // move of more than one Photo stops at either end. It does nothing while the
  // viewer is busy.
  //
  // 'up' and 'down' move one row of the grid that the steps go through. With
  // no grid on the page, they move one Photo.
  step: (move: PhotoMove) => void;
  // The Photos view and the person panel tell the viewer the number of
  // columns in their grids. The count is null when the grid closes.
  setColumns: (grid: PhotosFrom, count: number | null) => void;
  close: () => void;
  selected: (id: number) => void;

  mode: Readable<PhotoMode | null>;
  // Each action below starts only when the viewer is not busy. A new Tag or
  // an edit can also replace a pending Tag.
  tagFor: (personId: number, box: Box) => void;
  edit: (personId: number) => void;
  setBox: (box: Box) => void;
  untag: (personId: number) => void;
  askDelete: () => void;
  // Opens the form with the details of the Photo.
  askDetails: () => void;
  cancel: () => void;
  // Saves the pending Tag, removes the requested Tag, deletes the Photo, or
  // replaces it with its new version. It throws ApiError for a refusal, except
  // for the replace, which shows its refusal in the version.
  save: () => Promise<void>;
  // These save immediately. A refusal sets the mode to `refused`.
  choosePortrait: (personId: number) => Promise<void>;
  // Links the person to the shown Photo with no Box, or removes that link
  // (ADR-0046).
  relate: (personId: number) => Promise<void>;
  unrelate: (personId: number) => Promise<void>;
  // Gives the shown Photo its details (ADR-0045, ADR-0047), and its Origin
  // when that changed. It throws ApiError for a refusal. The form stays open
  // until `cancel`, so it can show the refusal.
  describe: (details: TypedPhotoDetails) => Promise<void>;
  // Compares the file with the shown Photo, and replaces the file of the
  // Photo when the match is sure. Else `save` replaces it, after the person
  // looks. The files are those that the person picked or dropped. More than one
  // file is a refusal, because a Photo has one file.
  replaceWith: (files: File[]) => Promise<void>;
  // Shows the new state of the shown Photo, when it is one of these. The app
  // state gives the Photos that it read again after each write (ADR-0042). The
  // mode stays when only the details or the Origin changed. A change of the
  // people or of the file ends the mode, because the mode can name them.
  changed: (photos: PhotoRow[]) => void;
}

export function openPhotoViewer(
  api: DatasetApi,
  selected: Selected,
  photos: Photos
): PhotoViewer {
  const opened = signal<PhotoRow | null>(null);
  const mode = signal<PhotoMode | null>(null);
  const from = signal<PhotosFrom>('person');
  const columns: Record<PhotosFrom, number | null> = {
    person: null,
    all: null
  };

  // The last list of the steps that had the shown Photo.
  let last: StepList | null = null;

  // The refusal of a write that ended while the form of the details was open. It
  // shows after the form closes.
  let heldRefusal: PhotoMode | null = null;

  // The list that the steps go through now, or null before the details come.
  function current(): StepList | null {
    if (from.get() === 'all') {
      const source = JSON.stringify(photos.filter.get());
      return { source, photos: photos.shown() };
    }
    const details = selected.details.get();
    return details === null
      ? null
      : { source: `person ${details.id}`, photos: details.photos };
  }

  // The list with the shown Photo put back at its position. The Photos view has
  // the order of all Photos. In the person panel, the Photo comes after the
  // nearest Photo that was before it.
  function putBack(shown: PhotoRow, was: PhotoRow[], now: PhotoRow[]) {
    const all = photos.all.get();
    if (from.get() === 'all' && Array.isArray(all)) {
      const ids = new Set([shown.id, ...now.map((p) => p.id)]);
      return all.filter((p) => ids.has(p.id));
    }
    const ids = now.map((p) => p.id);
    const at = was.findIndex((p) => p.id === shown.id);
    const before = was.slice(0, at).findLast((p) => ids.includes(p.id));
    const to = before === undefined ? 0 : ids.indexOf(before.id) + 1;
    return now.toSpliced(to, 0, shown);
  }

  // Each call remembers the list while it has the shown Photo. A write can take
  // the Photo out of the list. For example, a first Tag takes it out of the
  // Photos with no people. Then the Photo stays at its position until the next
  // step. A Photo that the filter never listed steps through all Photos.
  function among() {
    const shown = opened.get();
    const now = current();
    if (shown === null || now === null) return [];
    if (now.photos.some((p) => p.id === shown.id)) {
      last = now;
      return now.photos;
    }
    if (last?.source === now.source) {
      return putBack(shown, last.photos, now.photos);
    }
    const all = photos.all.get();
    return from.get() === 'all' && Array.isArray(all) ? all : now.photos;
  }

  // A move of rows as a move of Photos.
  function numbered(move: PhotoMove) {
    if (move !== 'up' && move !== 'down') return move;
    const row = columns[from.get()] ?? 1;
    return move === 'up' ? -row : row;
  }

  function show(photo: PhotoRow | null) {
    if (photo?.id !== opened.get()?.id) last = null;
    heldRefusal = null;
    mode.set(null);
    opened.set(photo);
  }

  // Shows the new state of the shown Photo. The form of the details stays open,
  // because it names no people.
  function renew(photo: PhotoRow) {
    if (mode.get()?.kind === 'describing') opened.set(photo);
    else show(photo);
  }

  function version() {
    const now = mode.get();
    return now?.kind === 'version' ? now.version : null;
  }

  // The version of a mode always holds the same NewVersion object. So an
  // older comparison can tell that its state has gone.
  function setVersion(next: NewVersion) {
    mode.set({ kind: 'version', version: next });
  }

  // A pending Tag can give way to another pending Tag.
  function canTag() {
    const now = mode.get();
    return now === null || now.kind === 'refused' || now.kind === 'tagging';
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
    if (opened.get()?.id === photo.id) renew(photo);
  }

  // Runs a write on the shown Photo, and shows the new Photo or the refusal.
  // It does nothing while the viewer is busy.
  async function write(
    action: PhotoAction,
    run: (photoId: number) => Promise<PhotoRow>
  ) {
    const photo = opened.get();
    if (photo === null || busy(mode.get())) return;
    mode.set(null);
    try {
      saved(await run(photo.id));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (opened.get()?.id !== photo.id) return;
      const refusal: PhotoMode = {
        kind: 'refused',
        action,
        reason: err.message
      };
      const now = mode.get();
      if (now === null) mode.set(refusal);
      else if (now.kind === 'describing') heldRefusal = refusal;
    }
  }

  // A refusal shows in the version.
  async function replace(photoId: number, match: PhotoMatch) {
    const { path, name, fit } = match;
    try {
      saved(await api.replacePhoto({ photoId, path, name, fit }));
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (opened.get()?.id === photoId) setVersion({ refused: err.message });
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
      if (version() === asking) setVersion({ refused: why });
      if (!(err instanceof ApiError)) throw err;
      return null;
    }
  }

  // Only the answer to the last comparison counts. A Cancel, another Photo or
  // another file makes a new version, so an older answer finds another state.
  async function compare(photoId: number, file: File) {
    const asking: NewVersion = { comparing: file.name };
    setVersion(asking);
    const match = await matched(photoId, file, asking);
    if (match === null || version() !== asking) return;
    if (match.match === 'sure') await replace(photoId, match);
    else setVersion({ match });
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
      const was = opened.get();
      const row = rows.find((p) => p.id === was?.id);
      if (was === null || row === undefined) return;
      const same =
        row.path === was.path &&
        JSON.stringify(row.people) === JSON.stringify(was.people);
      if (same) opened.set(row);
      else renew(row);
    },
    open(photo, at = 'person') {
      from.set(at);
      if (opened.get()?.id === photo.id) opened.set(photo);
      else show(photo);
      // This call remembers the list.
      among();
    },
    among,
    step(move) {
      if (busy(mode.get())) return;
      const shown = opened.get();
      const list = among();
      const at = list.findIndex((p) => p.id === shown?.id);
      if (at === -1) return;
      const to = indexAfter(numbered(move), at, list.length);
      if (to === null) return;
      show(list[to]!);
      among();
    },
    setColumns(grid, count) {
      columns[grid] = count;
    },
    close,
    selected(id) {
      const shown = opened.get();
      if (shown?.people.some((p) => p.personId === id) !== true) close();
    },

    mode,
    tagFor(personId, box) {
      if (opened.get() === null || !canTag()) return;
      mode.set({ kind: 'tagging', tag: { personId, box, moving: false } });
    },
    edit(personId) {
      const box = tagOf(personId)?.box;
      if (box === undefined || box === null || !canTag()) return;
      mode.set({ kind: 'tagging', tag: { personId, box, moving: true } });
    },
    setBox(box) {
      const now = mode.get();
      if (now?.kind !== 'tagging') return;
      mode.set({ kind: 'tagging', tag: { ...now.tag, box } });
    },
    untag(personId) {
      if (tagOf(personId) === undefined || busy(mode.get())) return;
      mode.set({ kind: 'removing', personId });
    },
    askDelete() {
      if (opened.get() === null || busy(mode.get())) return;
      mode.set({ kind: 'deleting' });
    },
    askDetails() {
      if (opened.get() === null || busy(mode.get())) return;
      mode.set({ kind: 'describing' });
    },
    cancel() {
      mode.set(heldRefusal);
      heldRefusal = null;
    },
    async save() {
      const photo = opened.get();
      const now = mode.get();
      if (photo === null || now === null) return;
      if (now.kind === 'version') {
        if ('match' in now.version) await replace(photo.id, now.version.match);
      } else if (now.kind === 'tagging') {
        const { personId, box } = now.tag;
        saved(await api.tag({ photoId: photo.id, personId, box }));
      } else if (now.kind === 'removing') {
        saved(await api.untag({ photoId: photo.id, personId: now.personId }));
      } else if (now.kind === 'deleting') {
        await remove(photo);
      }
    },
    async choosePortrait(personId) {
      if (tagOf(personId) === undefined) return;
      await write(
        'portrait',
        async (photoId) => await api.choosePortrait({ photoId, personId })
      );
    },
    async relate(personId) {
      await write(
        'relate',
        async (photoId) => await api.relate({ photoId, personId })
      );
    },
    async unrelate(personId) {
      await write(
        'unrelate',
        async (photoId) => await api.unrelate({ photoId, personId })
      );
    },
    async replaceWith(files) {
      const photo = opened.get();
      const [file, ...more] = files;
      if (photo === null || file === undefined || busy(mode.get())) return;
      if (more.length === 0) await compare(photo.id, file);
      else setVersion({ refused: `${files.length} files, but it needs one` });
    },
    async describe(details) {
      const photo = opened.get();
      if (photo === null) return;
      await describePhoto(api, photo.id, details, saved);
    }
  };
}
