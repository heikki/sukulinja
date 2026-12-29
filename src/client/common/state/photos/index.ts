import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { AddedPhoto, PhotoRow, TypedPhotoDetails } from '@/shared/types';

interface Adding {
  done: number;
  of: number;
}

// The Photos that the Photos view shows: all, those with no person, those with
// no Origin, or those with the Origin of this title (ADR-0044).
export type PhotoFilter =
  { all: true } | { noPeople: true } | { origin: string | null };

export const ALL_PHOTOS: PhotoFilter = { all: true };
export const NO_PEOPLE: PhotoFilter = { noPeople: true };

// New pictures, and the Origin that their form starts with.
export interface WaitingPhotos {
  files: File[];
  origin: string;
}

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

// The Origin that the form of new Photos starts with. It is the Origin of the
// filter. For another filter, it is the Origin of the newest Photo that has
// one, because a person often adds the Photos of one album in many parts.
function originForNew(all: PhotoRow[], filter: PhotoFilter) {
  if ('origin' in filter) return filter.origin ?? '';
  const newest = all
    .filter((p) => p.origin !== null)
    .reduce<PhotoRow | null>(
      (a, p) => (a !== null && a.id > p.id ? a : p),
      null
    );
  return newest?.origin ?? '';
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
  // The new pictures that wait for the person to give their Origin. The Photos
  // view asks for it, and the corner opens the view.
  waiting: Readable<WaitingPhotos | null>;
  // The pictures wait after a load of the Photos ends, so the Origin of the form
  // does not change while the person types.
  wait: (files: File[]) => Promise<void>;
  // The person gave the Origin or cancelled.
  stopWaiting: () => void;
  // True while the Photos view shows. Then only the view takes dropped pictures.
  viewing: Readable<boolean>;
  setViewing: (on: boolean) => void;
  // Adds the pictures one after another, and gives the new Photos the Origin
  // of this title, if any. The result is the first new Photo, else the first existing
  // Photo, else null.
  add: (files: File[], origin?: string | null) => Promise<PhotoRow | null>;
  adding: Readable<Adding | null>;
  refused: Readable<string[]>;
  dismiss: () => void;
}

export function openPhotos(api: DatasetApi): Photos {
  const all = signal<PhotoRow[] | null | 'failed'>(null);
  const origins = signal<string[]>([]);
  const filter = signal<PhotoFilter>(ALL_PHOTOS);
  const selecting = signal(false);
  const chosen = signal<ReadonlySet<number>>(new Set());
  const adding = signal<Adding | null>(null);
  const refused = signal<string[]>([]);
  const waiting = signal<WaitingPhotos | null>(null);
  const viewing = signal(false);
  // The number of the last wait. A newer wait or a stop drops an older one.
  let waits = 0;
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

  // Sends the refusal of the app to `why`. Any other error is a bug.
  async function noting<T>(why: string[], ask: () => Promise<T>) {
    try {
      return await ask();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      why.push(err.message);
      return null;
    }
  }

  // Adds the files one at a time, to say how far it has got.
  async function upload(files: File[], why: string[]) {
    const got: AddedPhoto[] = [];
    for (const [i, file] of files.entries()) {
      const one = await noting(why, async () => await api.addPhoto(file));
      if (one !== null) got.push(one);
      adding.set({ done: i + 1, of: files.length });
    }
    return got;
  }

  // The new Photos get the Origin. A Photo that the dataset had keeps its own
  // Origin. After a refusal, they stay as they were.
  async function withOrigin(got: AddedPhoto[], origin: string, why: string[]) {
    const photoIds = got.filter((g) => !g.already).map((g) => g.photo.id);
    if (photoIds.length === 0) return got;
    const set = await noting(
      why,
      async () => await api.setOrigin({ photoIds, origin })
    );
    const byId = new Map((set ?? []).map((p) => [p.id, p]));
    return got.map((g) => ({ ...g, photo: byId.get(g.photo.id) ?? g.photo }));
  }

  async function add(files: File[], origin: string | null = null) {
    if (files.length === 0 || adding.get() !== null) return null;
    const why: string[] = [];
    refused.set([]);
    adding.set({ done: 0, of: files.length });
    try {
      const got = await upload(files, why);
      const named = origin === null ? got : await withOrigin(got, origin, why);
      return named.find((g) => !g.already)?.photo ?? named[0]?.photo ?? null;
    } finally {
      adding.set(null);
      refused.set(why);
      void refresh();
    }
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
      const rows = await noting(
        [],
        async () => await api.movePhoto({ photoId, before })
      );
      if (rows === null) await refresh();
      else all.set(rows);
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
    waiting,
    async wait(files) {
      waits += 1;
      const mine = waits;
      refused.set([]);
      // After a failed load, the view needs the Photos to show the new ones.
      if (!asked) asking = load();
      await asking;
      if (mine !== waits) return;
      const rows = all.get();
      const origin = originForNew(
        Array.isArray(rows) ? rows : [],
        filter.get()
      );
      waiting.set({ files, origin });
    },
    stopWaiting() {
      waits += 1;
      waiting.set(null);
    },
    viewing,
    setViewing(on) {
      viewing.set(on);
    },
    add,
    adding,
    refused,
    dismiss() {
      refused.set([]);
    }
  };
}
