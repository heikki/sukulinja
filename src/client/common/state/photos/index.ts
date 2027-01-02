import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { PhotoRow, TypedPhotoDetails } from '@/shared/types';

// The Photos that the Photos view shows: all, those with no person, those with
// no Origin, or those with the Origin of this title (ADR-0044).
export type PhotoFilter =
  { all: true } | { noPeople: true } | { origin: string | null };

export const ALL_PHOTOS: PhotoFilter = { all: true };
export const NO_PEOPLE: PhotoFilter = { noPeople: true };

// Saves the details, and then the Origin when it changed. The result is the
// Photo after both. `saved` gets the Photo after each save. So a refused Origin
// does not hide the saved details.
export async function describePhoto(
  api: DatasetApi,
  photoId: number,
  { origin, ...details }: TypedPhotoDetails,
  saved: (row: PhotoRow) => void = () => undefined
) {
  const row = await api.describePhoto({ photoId, ...details });
  saved(row);
  if (row.origin === origin) return row;
  const [changed] = await api.setOrigin({ photoIds: [photoId], origin });
  if (changed !== undefined) saved(changed);
  return changed ?? row;
}

export function passes(photo: PhotoRow, filter: PhotoFilter) {
  if ('noPeople' in filter) return photo.people.length === 0;
  return 'all' in filter || photo.origin === filter.origin;
}

// Every Photo of the dataset, as the Photos view lists them. The state asks for
// them at the first show. It asks again after a save or removal of a Tag,
// because that changes their people. It also asks again after an add or delete
// of a Photo, and after a change of an Origin.
//
// The view shows the Photos that pass its filter. In its Choose mode, a click
// chooses a Photo, and the chosen Photos get one Origin together.
export interface Photos {
  // Each Photo, in the order of the Timeline (ADR-0047). It is null until they
  // come.
  all: Readable<PhotoRow[] | null | 'failed'>;
  // The titles of the Origins, in alphabetic order.
  origins: Readable<string[]>;
  filter: Readable<PhotoFilter>;
  setFilter: (filter: PhotoFilter) => void;
  // The Photos that pass the filter, in the order of `all`.
  shown: () => PhotoRow[];
  selecting: Readable<boolean>;
  // Starts or stops the Choose mode. A stop forgets the chosen Photos.
  select: (on: boolean) => void;
  chosen: Readable<ReadonlySet<number>>;
  // Chooses the Photo, or takes it back when it is chosen.
  choose: (photoId: number) => void;
  // The chosen Photos become exactly these, for a drag over the list.
  chooseOnly: (photoIds: Iterable<number>) => void;
  // Gives the Photos the Origin of this title, or none for null. The result is
  // the changed Photos. It throws ApiError for a refusal.
  setOrigin: (photoIds: number[], origin: string | null) => Promise<PhotoRow[]>;
  // Gives the Photo its details (ADR-0045, ADR-0047), and its Origin when that
  // changed. The result is the changed Photo. It throws ApiError for a
  // refusal.
  describe: (photoId: number, details: TypedPhotoDetails) => Promise<PhotoRow>;
  // Moves the Photo on the Timeline, before another Photo, or last for null.
  // After a refusal, it asks for the Photos again.
  move: (photoId: number, before: number | null) => Promise<void>;
  // Asks for them, unless they came or a request runs.
  load: () => void;
  // The result is null after a failure.
  loaded: () => Promise<PhotoRow[] | null>;
  // Asks for them again, when they came before or a request runs. The result
  // is the new Photos, or null when no new Photos came.
  refresh: () => Promise<PhotoRow[] | null>;
  // True while the Photos view shows. Then only the view takes dropped pictures.
  viewing: Readable<boolean>;
  setViewing: (on: boolean) => void;
}

export function openPhotos(api: DatasetApi): Photos {
  const all = signal<PhotoRow[] | null | 'failed'>(null);
  const origins = signal<string[]>([]);
  const filter = signal<PhotoFilter>(ALL_PHOTOS);
  const selecting = signal(false);
  const chosen = signal<ReadonlySet<number>>(new Set());
  const viewing = signal(false);
  const req = new Latest();
  let asked = false;
  let asking: Promise<unknown> = Promise.resolve();

  // An Origin with no Photos now is gone, so its filter goes too. A Photo that
  // is gone is not chosen.
  function came(rows: PhotoRow[], titles: string[]) {
    all.set(rows);
    origins.set(titles);
    const was = filter.get();
    if (
      'origin' in was &&
      was.origin !== null &&
      !titles.includes(was.origin)
    ) {
      filter.set(ALL_PHOTOS);
    }
    const ids = new Set(rows.map((p) => p.id));
    const kept = [...chosen.get()].filter((id) => ids.has(id));
    if (kept.length !== chosen.get().size) chosen.set(new Set(kept));
  }

  // The result is the Photos that came, or null when a newer request took
  // over or the request failed.
  async function load(): Promise<PhotoRow[] | null> {
    asked = true;
    const got = await req.run(
      async (s) => await Promise.all([api.photos(s), api.origins(s)])
    );
    if (got === undefined) return null;
    if (got !== null) {
      came(...got);
      return got[0];
    }
    asked = false;
    // A failed refresh keeps the shown Photos.
    if (!Array.isArray(all.get())) all.set('failed');
    return null;
  }

  async function refresh() {
    if (!asked && !Array.isArray(all.get())) return null;
    const got = load();
    asking = got;
    return await got;
  }

  function shown() {
    const rows = all.get();
    if (!Array.isArray(rows)) return [];
    const by = filter.get();
    return rows.filter((p) => passes(p, by));
  }

  return {
    all,
    origins,
    filter,
    // A chosen Photo that the filter hides is not chosen now.
    setFilter(to) {
      filter.set(to);
      const rows = all.get();
      if (!Array.isArray(rows) || chosen.get().size === 0) return;
      const ids = new Set(rows.filter((p) => passes(p, to)).map((p) => p.id));
      chosen.set(new Set([...chosen.get()].filter((id) => ids.has(id))));
    },
    shown,
    selecting,
    select(on) {
      selecting.set(on);
      chosen.set(new Set());
    },
    chosen,
    choose(photoId) {
      const next = new Set(chosen.get());
      if (!next.delete(photoId)) next.add(photoId);
      chosen.set(next);
    },
    chooseOnly(photoIds) {
      chosen.set(new Set(photoIds));
    },
    async setOrigin(photoIds, origin) {
      return await api.setOrigin({ photoIds, origin });
    },
    async describe(photoId, details) {
      return await describePhoto(api, photoId, details);
    },
    async move(photoId, before) {
      try {
        all.set(await api.movePhoto({ photoId, before }));
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        await refresh();
      }
    },
    load() {
      if (!asked) asking = load();
    },
    async loaded() {
      if (!asked) asking = load();
      await asking;
      const rows = all.get();
      return Array.isArray(rows) ? rows : null;
    },
    refresh,
    viewing,
    setViewing(on) {
      viewing.set(on);
    }
  };
}
