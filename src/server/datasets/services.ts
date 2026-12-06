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
import type { SyncPart } from '@/shared/types';

import { backUp } from './backup';
import { createPersonDetails } from './person-details';
import { copyPhotoFiles } from './sync/photos';
import { readTree } from './sync/read';
import type { TreeData } from './sync/read';
import { sync, syncPreview } from './sync/sync';

// The other dataset of a sync: its tree and its media folder.
interface SyncSource {
  tree: TreeData;
  mediaDir: string;
}

// The name of the other dataset, and the parts that the sync brings.
interface SyncChoice {
  from: string;
  parts: readonly SyncPart[];
}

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
    // The tree and the media folder, as a sync from this dataset reads them.
    syncSource: (): SyncSource => ({ tree: readTree(db), mediaDir }),
    // Makes this dataset the same as another dataset (sync/sync.ts). The run
    // first makes a backup, and copies the files of the Photos there.
    sync: {
      preview: (there: SyncSource, o: SyncChoice) =>
        syncPreview(db, there.tree, o),
      async run(there: SyncSource, o: SyncChoice) {
        backUp(db);
        if (o.parts.includes('photos')) {
          await copyPhotoFiles(there.tree.photos, there.mediaDir, mediaDir);
        }
        return db.transaction(() => sync(db, there.tree, { ...o, changed }))();
      }
    }
  };
}

export type DatasetServices = ReturnType<typeof openServices>;
