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
import { readTree } from './sync/read';
import type { TreeData } from './sync/read';
import { sync, syncPreview } from './sync/sync';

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
    backUp: () => backUp(db),
    // The people, families and Facts, as a sync from this dataset reads them.
    treeData: () => readTree(db),
    // Makes this dataset the same as another dataset (sync/sync.ts). The run
    // first makes a backup.
    sync: {
      preview: (there: TreeData, from: string) => syncPreview(db, there, from),
      run(there: TreeData, from: string) {
        backUp(db);
        return db.transaction(() => sync(db, there, from, changed))();
      }
    }
  };
}

export type DatasetServices = ReturnType<typeof openServices>;
