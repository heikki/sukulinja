// The operations of a dataset, built one time for its Database. The routes
// answer requests with them, and the assistant reads through them. Each
// operation that changes the dataset writes its Change into the Changes of the
// dataset.

import type { Database } from 'bun:sqlite';

import { openChanges } from '../changes/changes';
import type { NewChange } from '../changes/changes';
import type { DatasetCitations } from '../citations';
import { createFacts } from '../facts/facts';
import { createPersonDetails } from '../person-details';
import { createDeletion } from '../persons/delete';
import { createMove } from '../persons/move';
import { createPersons } from '../persons/persons';
import { createRelatives } from '../persons/relatives';
import { createUnlink } from '../persons/unlink';
import { createPhotos, openPhotoFiles, openTags } from '../photos';
import { createReminders } from '../reminders/reminders';
import { createTree } from '../tree';
import { backUp } from './backup';

export function openServices(
  db: Database,
  scans: DatasetCitations,
  mediaDir: string
) {
  const changes = openChanges(db, scans);
  function changed(change: NewChange) {
    changes.add(change);
  }
  const photos = createPhotos(db);
  return {
    changes,
    // The Citations of the dataset, and the Astia Links of its references.
    scans,
    tree: createTree(db),
    personDetails: createPersonDetails(db, scans),
    reminders: createReminders(db, scans),
    photos,
    facts: createFacts(db, changed),
    tags: openTags(db, photos, changed),
    photoFiles: openPhotoFiles(db, mediaDir, photos, changed),
    relatives: createRelatives(db, changed),
    persons: createPersons(db, changed),
    unlinking: createUnlink(db, changed),
    deletion: createDeletion(db, changed),
    moving: createMove(db, changed),
    // Makes a copy of the current database and gives its path.
    backUp: () => backUp(db)
  };
}

export type DatasetServices = ReturnType<typeof openServices>;
