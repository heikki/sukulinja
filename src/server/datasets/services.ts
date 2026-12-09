// The routes answer requests with them, and the assistant reads through them.
// Each operation that changes the dataset writes its Change into the Changes of
// the dataset.

import type { Database } from 'bun:sqlite';

import { openChanges } from '@/server/changes/changes';
import type { NewChange } from '@/server/changes/changes';
import type { DatasetCitations } from '@/server/citations';
import { createFacts } from '@/server/facts/facts';
import { createNotes } from '@/server/notes/notes';
import { createDeletion } from '@/server/persons/delete';
import { createMove } from '@/server/persons/move';
import { createPersons } from '@/server/persons/persons';
import { createRelatives } from '@/server/persons/relatives';
import { createTree } from '@/server/persons/tree';
import { createUnlink } from '@/server/persons/unlink';
import {
  createPhotos,
  openOrigins,
  openPhotoFiles,
  openPhotoVersions,
  openTags,
  openTimeline,
  openTitles,
  photoName
} from '@/server/photos';
import { createReminders } from '@/server/reminders/reminders';

import { backUp } from './backup';
import { createPersonDetails } from './person-details';
import { readCitations } from './sync/citations';
import { readNotes } from './sync/notes';
import { copyPhotoFiles } from './sync/photos';
import { readPhotos, readTree } from './sync/read';
import type { PhotoData } from './sync/read';
import { sync, syncPreview } from './sync/sync';
import type { SyncChoice, SyncSource } from './sync/sync';

// The other dataset of a sync, with its media folder.
type SyncFiles = SyncSource & { mediaDir: string };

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
  const timeline = openTimeline(db);
  const titles = openTitles(db, photos, timeline, changed);
  const notes = createNotes(db, changed);
  return {
    changes,
    scans,
    tree: createTree(db),
    personDetails: createPersonDetails(db, scans, notes),
    reminders: createReminders(db, scans),
    photos,
    facts: createFacts(db, changed),
    notes,
    tags: openTags(db, photos, changed),
    origins: openOrigins(db, photos, changed),
    timeline,
    titles,
    photoFiles: openPhotoFiles(db, mediaDir, { photos, titles }, changed),
    photoVersions: openPhotoVersions(db, mediaDir, photos, changed),
    relatives: createRelatives(db, changed),
    persons: createPersons(db, changed),
    unlinking: createUnlink(db, changed),
    deletion: createDeletion(db, changed),
    moving: createMove(db, changed),
    backUp: () => backUp(db),
    // The tree, the Citations, the Photos and the media folder, as a sync from this dataset
    // reads them.
    syncSource: (): SyncFiles => ({
      tree: readTree(db),
      notes: readNotes(db),
      citations: readCitations(db),
      photos: readPhotos(db),
      mediaDir
    }),
    // Makes this dataset the same as another dataset (sync/sync.ts). The run
    // first makes a backup, and copies the files of the Photos there. A Photo
    // with no file in either folder does not come.
    sync: {
      preview: (there: SyncSource, choice: SyncChoice) =>
        syncPreview(db, there, choice),
      async run(there: SyncFiles, choice: SyncChoice) {
        backUp(db);
        let missing: PhotoData[] = [];
        if (choice.parts.includes('photos')) {
          missing = await copyPhotoFiles(
            there.photos,
            there.mediaDir,
            mediaDir
          );
        }
        const photos = there.photos.filter((p) => !missing.includes(p));
        const report = db.transaction(() =>
          sync(db, { ...there, photos }, choice, changed)
        )();
        const lost = missing.map((p) => `${photoName(p)}: no file`);
        return { ...report, skipped: [...report.skipped, ...lost] };
      }
    }
  };
}

export type DatasetServices = ReturnType<typeof openServices>;
