// The parishes with church books that the app finds in Astia. The data folder
// keeps them for the install (parishes.json), so all datasets use them. A
// parish has no name of its own. It is its Astia archive ("… seurakunnan
// arkisto"), with the title of the archive, and the spellings of the parish
// from references. Each spelling links into the archive.

import { readFileSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

export interface Parish {
  archiveId: string;
  spellings: string[];
}

// The parishes of a data folder before it has its own parishes.json. A person
// found these parishes by hand, before the app could find them. The
// FamilySearch "Mikkeli" baptisms are older than the town parish (1844). They
// are in the books of the rural parish.
export const STARTING_PARISHES: readonly Parish[] = [
  { archiveId: '1200716382', spellings: ['Antrea'] },
  { archiveId: '1194659536', spellings: ['Hankasalmi'] },
  { archiveId: '1202439501', spellings: ['Haukivuori'] },
  { archiveId: '1203505721', spellings: ['Hirvensalmi'] },
  { archiveId: '1212061565', spellings: ['Joroinen'] },
  { archiveId: '1212295491', spellings: ['Juva'] },
  { archiveId: '1212989643', spellings: ['Kangasniemi'] },
  { archiveId: '1852428855', spellings: ['Kirvu'] },
  { archiveId: '1853665727', spellings: ['Kivennapa'] },
  {
    archiveId: '1854401336',
    spellings: ['Mikkelin maaseurakunta', 'Mikkeli', 'Mikkeli Maaseurakunta']
  },
  { archiveId: '1856083369', spellings: ['Mäntyharju'] },
  { archiveId: '1225495701', spellings: ['Pieksämäki', 'Pieksamaki'] },
  { archiveId: '1192981148', spellings: ['Rautalampi'] },
  { archiveId: '1231967062', spellings: ['Sääminki'] }
];

export interface Parishes {
  // The archive that the spelling links into, or null for an unknown spelling.
  archiveOf: (spelling: string | null) => string | null;
  // The archives of the given spellings. The most frequent archive is first.
  ranked: (spellings: Array<string | null>) => string[];
  // The archive of every parish, one time each, in the order of addition.
  archives: () => string[];
  // Every parish, in the order of addition.
  all: () => Parish[];
  // From now on, the spelling links into the archive and into no other archive.
  // If the archive is not a parish, the function makes a parish for it.
  link: (spelling: string, archiveId: string) => Promise<void>;
  // Adds the archive to the parishes with no spelling, unless it is a parish
  // already.
  add: (archiveId: string) => Promise<void>;
  // Removes the archive from the parishes, unless a spelling links into it. The
  // result is true when the archive was removed.
  remove: (archiveId: string) => Promise<boolean>;
  // The stamp changes when the archive of a spelling, or the archives, can have
  // changed.
  stamp: () => number;
}

// Parishes that `load` reads at the first request. `save` saves each change as
// a whole file, one change after the other.
function parishesOver(
  load: () => Parish[],
  save: (list: Parish[]) => Promise<void>
) {
  let list: Parish[] | null = null;
  let archiveOf = new Map<string, string>();
  let version = 0;
  let saving: Promise<void> = Promise.resolve();

  function index(of: Parish[]) {
    list = of;
    archiveOf = new Map(
      of.flatMap((p) => p.spellings.map((s) => [s, p.archiveId]))
    );
  }

  function read() {
    if (list === null) index(load());
    return list!;
  }

  // Applies the change to the list and saves the list.
  async function change(next: Parish[]) {
    index(next);
    version += 1;
    const saved = copyOf(next);
    saving = saving
      .catch(() => undefined)
      .then(async () => {
        await save(saved);
      });
    await saving;
  }

  function withArchive(of: Parish[], archiveId: string) {
    return of.some((p) => p.archiveId === archiveId)
      ? of
      : [...of, { archiveId, spellings: [] }];
  }

  const parishes: Parishes = {
    archiveOf(spelling) {
      read();
      return spelling === null ? null : (archiveOf.get(spelling) ?? null);
    },
    ranked(spellings) {
      const cited = new Map<string, number>();
      for (const s of spellings) {
        const archive = parishes.archiveOf(s);
        if (archive !== null) cited.set(archive, (cited.get(archive) ?? 0) + 1);
      }
      return [...cited.keys()].sort((a, b) => cited.get(b)! - cited.get(a)!);
    },
    archives: () => [...new Set(read().map((p) => p.archiveId))],
    all: () => copyOf(read()),
    async link(spelling, archiveId) {
      const next = withArchive(read(), archiveId).map((p) => {
        const others = p.spellings.filter((s) => s !== spelling);
        return {
          archiveId: p.archiveId,
          spellings: p.archiveId === archiveId ? [...others, spelling] : others
        };
      });
      await change(next);
    },
    async add(archiveId) {
      const now = read();
      const next = withArchive(now, archiveId);
      if (next !== now) await change(next);
    },
    async remove(archiveId) {
      const now = read();
      const parish = now.find((p) => p.archiveId === archiveId);
      if (parish === undefined) return true;
      if (parish.spellings.length > 0) return false;
      await change(now.filter((p) => p !== parish));
      return true;
    },
    stamp: () => version
  };
  return parishes;
}

function copyOf(list: readonly Parish[]) {
  return list.map((p) => ({
    archiveId: p.archiveId,
    spellings: [...p.spellings]
  }));
}

// Writes the whole file under another name, then renames it over the file. Thus
// a reader never sees half of it.
async function writeJson(folder: string, path: string, value: unknown) {
  await mkdir(folder, { recursive: true });
  const part = `${path}.part`;
  await Bun.write(part, `${JSON.stringify(value, null, 2)}\n`);
  await rename(part, path);
}

// The parishes of the data folder: its parishes.json, or the starting parishes
// until the first change writes the file. The module reads them one time, at
// the first request. Only the app changes them.
export function openParishes(folder: string): Parishes {
  const path = join(folder, 'parishes.json');
  function load() {
    try {
      const text = readFileSync(path, 'utf8');
      return (JSON.parse(text) as { parishes: Parish[] }).parishes;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return copyOf(STARTING_PARISHES);
      }
      throw err;
    }
  }
  return parishesOver(load, async (parishes) => {
    await writeJson(folder, path, { parishes });
  });
}

// Parishes in memory only, for tests and tools that save nothing. The default
// is the starting parishes.
export function memoryParishes(
  list: readonly Parish[] = STARTING_PARISHES
): Parishes {
  return parishesOver(
    () => copyOf(list),
    async () => {
      // Nothing to save. The parishes stay in memory only.
    }
  );
}
