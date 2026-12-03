// The routes answer requests with them, and the assistant reads through them.
// Each operation that changes the dataset writes its Change into the Changes of
// the dataset.

import type { Database } from 'bun:sqlite';

import { openChanges } from '@/server/changes/changes';
import type { NewChange } from '@/server/changes/changes';
import type { DatasetCitations } from '@/server/citations';
import { createFacts } from '@/server/facts/facts';
import { createDeletion } from '@/server/persons/delete';
import { createMove } from '@/server/persons/move';
import { createPersons } from '@/server/persons/persons';
import { createRelatives } from '@/server/persons/relatives';
import { createTree } from '@/server/persons/tree';
import { createUnlink } from '@/server/persons/unlink';
import { createPhotos, openPhotoFiles, openTags } from '@/server/photos';
import { createReminders } from '@/server/reminders/reminders';

import { backUp } from './backup';
import { createPersonDetails } from './person-details';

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
    backUp: () => backUp(db)
  };
}

export type DatasetServices = ReturnType<typeof openServices>;
