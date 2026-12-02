// Matches the estimates on an Image when the Scan viewer asks (ADR-0029). One
// question asks for all estimates on that Image. Then the search asks about
// each Image around it for the estimates that it did not find. It checks each
// answer (`confirms`, reader.ts) and saves a Match when the answer confirms
// one. The person still confirms or discards the Match in the Scan viewer. The
// search makes no Conversion.

import type { LinkResolution } from '@/common/types';

import type { ImageRef } from '../../astia/astia';
import type { ChurchBookRef } from '../record';
import type { Scans } from '../scans';
import { around, personOf } from './matcher';
import type { MissReason } from './matcher';
import { confirms } from './reader';
import type { EntryReading, Person, Reader } from './reader';

// The result of the search. `links` gives the Links of the reference after the
// search. `missed` is null when the search saved a Match. Otherwise it gives
// the reason.
export interface Found {
  resolution: LinkResolution;
  missed: string | null;
}

// Looks for every reference with an estimate on the Image `at`, with one
// question (ADR-0029). Then it looks for the references that it did not find on
// the Images around it. It asks one question for each Image, nearest first, as
// far as `around` looks. The result gives the Links of each reference after the
// search. It also gives null for a saved Match, or else the reason for no
// Match.
export async function findAllOnImage(
  scans: Scans,
  at: ImageRef,
  refs: ChurchBookRef[],
  reader: Reader
): Promise<Found[]> {
  const { findEntries } = reader;
  if (findEntries === undefined) throw new Error('No reader for all at once');
  const asking = await Promise.all(
    refs.map(async (ref) => await askingOf(scans, at, ref))
  );
  // The reason for each reference with no Match so far. A reference that the
  // search did not read yet has null.
  const missed = new Map<Asking, string | null>(
    asking.flatMap((a) => (a.missed === null ? [] : [[a, a.missed]]))
  );
  let pending = asking.filter((a) => a.missed === null);
  const images = Math.max(0, ...pending.map((a) => a.images));
  for (const image of around(at.image, images)) {
    if (pending.length === 0) break;
    const on = { volumeId: at.volumeId, image };
    // eslint-disable-next-line no-await-in-loop -- nearest first, stop when all are found
    const readings = await findEntries(
      on,
      pending.map((a) => a.person)
    );
    const still: Searched[] = [];
    for (const [i, a] of pending.entries()) {
      const reading = readings[i]!;
      // eslint-disable-next-line no-await-in-loop -- one save after another
      const done = await saved(scans, on, a, reading);
      if (done === undefined) {
        still.push(a);
        if (!('unreadable' in reading)) missed.set(a, 'name not found');
      } else {
        missed.set(a, done);
      }
    }
    pending = still;
  }
  return await Promise.all(
    asking.map(async (a) => {
      const why = missed.get(a);
      return {
        resolution: await scans.resolveRef(a.ref),
        missed: why === undefined ? 'unreadable' : why
      };
    })
  );
}

// The person of a reference, the label of its Volume and its count of Images.
// Or the reason why the search does not ask about it.
interface Searched {
  ref: ChurchBookRef;
  missed: null;
  person: Person;
  volume: string;
  images: number;
}
type Asking = Searched | { ref: ChurchBookRef; missed: MissReason };

async function askingOf(
  scans: Scans,
  at: ImageRef,
  ref: ChurchBookRef
): Promise<Asking> {
  if (ref.name === null) return { ref, missed: 'no name' };
  const candidates = await scans.matchCandidates(ref);
  const c = candidates.find((v) => v.volumeId === at.volumeId);
  if (c === undefined) return { ref, missed: 'no candidate volume' };
  const person = personOf(ref, ref.name);
  return { ref, missed: null, person, volume: c.volume, images: c.images };
}

// Saves the Match that a reading on `at` confirms. The result is null for a
// saved Match, or else the reason. It is undefined when the reading did not
// find the person, so the search continues.
async function saved(
  scans: Scans,
  at: ImageRef,
  { ref, person, volume }: Searched,
  reading: EntryReading
) {
  if (!confirms(person, reading)) return undefined;
  const box = 'unreadable' in reading ? null : (reading.box ?? null);
  if (box === null) return 'no box';
  const match = { confirmed: true as const, ...at, volume };
  const refused = await scans.saveMatch(ref, { ...match, box });
  return refused === null ? null : refused.rejected;
}

// Wraps the reader and counts its questions.
export function counting(reader: Reader) {
  let asked = 0;
  function counted<A extends unknown[], T>(ask: (...a: A) => Promise<T>) {
    return async (...a: A) => {
      asked += 1;
      return await ask(...a);
    };
  }
  return {
    reader: {
      ...reader,
      pageNumbers: counted(reader.pageNumbers),
      findEntry: counted(reader.findEntry),
      ...(reader.findEntries === undefined
        ? {}
        : { findEntries: counted(reader.findEntries) })
    } satisfies Reader,
    asked: () => asked
  };
}
