// Reads and writes a GEDZIP (FamilySearch GEDCOM 7.0, chapter 4). It is one zip
// with the dataset as `gedcom.ged` and every local file that it names. Each
// entry is at the path of its FILE. After an unpack into a folder, the media
// resolve against that folder, as next to a `.ged`.

import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { unzipSync, zipSync } from 'fflate';

const GEDCOM_ENTRY = 'gedcom.ged';

class GedzipError extends Error {}

// An entry can be written under the folder only if its name cannot go out of
// the folder. Names in an archive are untrusted.
function isSafe(name: string) {
  return (
    name !== '' && !name.startsWith('/') && !name.split('/').includes('..')
  );
}

// Folders, the dataset itself, and the `__MACOSX/` copies from the Compress
// command of Finder are not media.
function isMedia(name: string) {
  return (
    name !== GEDCOM_ENTRY &&
    !name.endsWith('/') &&
    !name.startsWith('__MACOSX/')
  );
}

function entryNames(zip: Uint8Array) {
  const names: string[] = [];
  try {
    unzipSync(zip, {
      filter: (f) => {
        names.push(f.name);
        return false;
      }
    });
  } catch {
    throw new GedzipError('not a zip archive');
  }
  return names;
}

// Inflates one entry at a time, so a large archive does not go into memory as a
// whole.
function entry(zip: Uint8Array, name: string) {
  const bytes = unzipSync(zip, { filter: (f) => f.name === name })[name];
  if (bytes === undefined) throw new GedzipError(`can't read ${name}`);
  return bytes;
}

// Writes the media of the archive under `dir`. It returns the GEDCOM text and
// the written media, by entry name. The function does not write an entry with a
// name that goes out of `dir`, so a FILE with that name is missing.
export async function unpackGedzip(zip: Uint8Array, dir: string) {
  const names = entryNames(zip);
  if (!names.includes(GEDCOM_ENTRY)) {
    throw new GedzipError(`no ${GEDCOM_ENTRY} at the top of the archive`);
  }
  const text = new TextDecoder().decode(entry(zip, GEDCOM_ENTRY));
  const files = names.filter((n) => isMedia(n) && isSafe(n));
  /* eslint-disable no-await-in-loop -- one entry inflated at a time */
  for (const name of files) {
    const dest = join(dir, name);
    await mkdir(dirname(dest), { recursive: true });
    await Bun.write(dest, entry(zip, name));
  }
  /* eslint-enable no-await-in-loop */
  return { text, files };
}

// Makes a GEDZIP of a GEDCOM text and its media, by entry name. Photos are
// stored with no compression, because JPEGs do not get smaller.
export function packGedzip(text: string, media: Map<string, Uint8Array>) {
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    [GEDCOM_ENTRY]: [new TextEncoder().encode(text), { level: 6 }]
  };
  for (const [name, bytes] of media) files[name] = [bytes, { level: 0 }];
  return zipSync(files);
}
