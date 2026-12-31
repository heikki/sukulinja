// The files of the pins in a data folder. More than one process can save into
// one folder at the same time, for example the dev server and the app. Each
// save takes pins.lock, reads pins.local.json again, applies all its changes,
// and renames a whole new file over it. Reads take no lock, because the rename
// makes sure that they never see half a file.

import { readIfThere, writeJson } from '@/server/common/json-file';

import type { Pins } from './types';

// The datasets now keep the Record pins and Reference pins (citations/myheritage/pins/record-links.ts).
// The pins left here are the pins that no dataset cites.
export type LocalPins = Pins;

// Reads the local pins. There are none when the file does not exist yet.
export async function readLocalFile(path: string): Promise<LocalPins> {
  const local = await readIfThere<Partial<LocalPins>>(path);
  return { volumes: local?.volumes ?? {}, references: local?.references ?? {} };
}

export async function writeLocalFile(path: string, local: LocalPins) {
  await writeJson(path, local);
}
