// Brings the changes of another dataset into this dataset, one way (ADR-0043).
// The other dataset is the model. The sync finds the twin of each person and
// family there (match.ts). Then this dataset becomes the same:
//
// - A twin takes the name and sex from there.
// - A Fact there replaces its pair here, or the sync adds it. A Fact here with
//   no pair there goes.
// - A person there with a connection to a twin comes here with their Facts, in
//   the same place in their families. A twin moves to the parents that they
//   have there, and leaves a family that they are not in there.
// - A person here with no twin there goes.
//
// The steps go through the rules of the app. So the sync does not cut the tree
// (ADR-0021), and it tells each step that the app refused. A person or family
// that the sync brings, or pairs by name, keeps the UID from there. So the
// next sync finds the twin by UID. Each change is a Change here, as the same
// change by hand is.
//
// The people part also brings the notes of people, families and Facts
// (notes.ts). The sync can also bring the sources and Citations
// (citations.ts), and the Photos and the Tags of people (photos.ts). The
// caller chooses the parts.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { backUp } from '@/server/datasets/backup';
import { photoName } from '@/server/photos';
import type { SyncPart } from '@/shared/operations/sync';
import type { SyncReport } from '@/shared/types';

import { bringPeople } from './bring';
import { syncCitations } from './citations';
import type { CitationsData } from './citations';
import { pairFacts, sameFact } from './facts';
import type { Owner } from './facts';
import { leaveOut } from './leave';
import { matchTwins } from './match';
import { syncNotes } from './notes';
import type { NoteData } from './notes';
import { copyPhotoFiles, syncPhotos } from './photos';
import { readTree } from './read';
import type { FactData, PersonData, PhotoData, TreeData } from './read';
import {
  changedAny,
  emptyReport,
  nameOf,
  openRun,
  sexOf,
  sumReports
} from './run';
import type { Run } from './run';

// The maximum number of passes. One pass is enough, unless a refused step
// waits for a later step.
const PASSES = 5;

function syncFacts(
  run: Run,
  owner: Owner,
  there: FactData[],
  here: FactData[]
) {
  const { report } = run;
  const { pairs, added, removed } = pairFacts(there, here);
  for (const [t, h] of pairs) {
    if (sameFact(t, h)) continue;
    run.facts.edit(owner, h, t);
    report.facts.changed += 1;
  }
  for (const t of added) {
    run.facts.add(owner, t);
    report.facts.added += 1;
  }
  for (const h of removed) {
    if (run.factRemoval.remove(owner.personId, h.id)) report.facts.removed += 1;
  }
}

// The name there, when it differs from the name here. A person with no name
// there keeps the name here.
function newName(t: PersonData, h: PersonData) {
  const name = {
    given: (t.given ?? '').trim(),
    surname: (t.surname ?? '').trim(),
    sex: sexOf(t, h.sex)
  };
  if (name.given === '' && name.surname === '') return null;
  const same =
    name.given === (h.given ?? '').trim() &&
    name.surname === (h.surname ?? '').trim() &&
    name.sex === h.sex;
  return same ? null : name;
}

function syncPerson(run: Run, t: PersonData, h: PersonData) {
  const { report } = run;
  const name = newName(t, h);
  if (name !== null) {
    const answer = run.persons.edit(h.id, name);
    if (answer !== null && 'rejected' in answer) {
      report.skipped.push(`${nameOf(t)}: ${answer.rejected}`);
    } else report.names += 1;
  }
  syncFacts(
    run,
    { scope: 'person', id: h.id, personId: h.id },
    t.facts,
    h.facts
  );
}

// The people and families paired by name take the UID from there.
function takeUids(run: Run) {
  const { there, here, twins, report } = run;
  for (const [t, h] of twins.persons) {
    const uid = there.persons.get(t)!.uid;
    if (uid === null || here.persons.get(h)!.uid === uid) continue;
    run.db.run('UPDATE persons SET uid = ? WHERE id = ?', [uid, h]);
    report.paired += 1;
  }
  for (const [t, h] of twins.families) {
    const uid = there.families.get(t)!.uid;
    if (uid === null || here.families.get(h)!.uid === uid) continue;
    run.db.run('UPDATE families SET uid = ? WHERE id = ?', [uid, h]);
  }
}

function syncTwins(run: Run) {
  const { there, here, twins } = run;
  for (const [t, h] of twins.persons) {
    syncPerson(run, there.persons.get(t)!, here.persons.get(h)!);
  }
  for (const [t, h] of twins.families) {
    const g = here.families.get(h)!;
    // A Change of a family is on a spouse.
    const personId = g.husband ?? g.wife;
    if (personId === null) continue;
    const owner = { scope: 'family' as const, id: h, personId };
    syncFacts(run, owner, there.families.get(t)!.facts, g.facts);
  }
}

// The other dataset of a sync: its tree and its Photos.
export interface SyncSource {
  tree: TreeData;
  notes: NoteData[];
  citations: CitationsData;
  photos: PhotoData[];
}

// The name of the other dataset, and the parts that the sync brings.
export interface SyncChoice {
  from: string;
  parts: readonly SyncPart[];
}

type Changed = (change: NewChange) => void;

// The sync always finds the twins, because each part needs them. The Photos
// come after the people, so that a Tag can be on a person that the pass
// brought. A person that the pass brought has a twin from the next pass.
function onePass(
  db: Database,
  there: SyncSource,
  parts: readonly SyncPart[],
  out: { report: SyncReport; changed: Changed }
) {
  const here = readTree(db);
  const twins = matchTwins(there.tree, here);
  const { report, changed } = out;
  const pass = openRun({ db, there: there.tree, here, twins, report, changed });
  if (parts.includes('people')) {
    takeUids(pass);
    syncTwins(pass);
    bringPeople(pass);
    leaveOut(pass);
    syncNotes(pass, there.notes);
  }
  if (parts.includes('sources')) syncCitations(pass, there.citations);
  if (parts.includes('photos')) syncPhotos(pass, there.photos);
  return twins;
}

// The passes repeat until a pass changes nothing, because a step that the app
// refused can go after the steps of the pass. Run it in a transaction, so that
// a failure leaves no half sync.
export function sync(
  db: Database,
  there: SyncSource,
  choice: SyncChoice,
  changed: Changed
): SyncReport {
  let total = emptyReport(choice.from);
  for (let pass = 0; pass < PASSES; pass += 1) {
    const report = emptyReport(choice.from);
    const twins = onePass(db, there, choice.parts, { report, changed });
    report.apart = there.tree.persons.size - twins.persons.size;
    // The refusals of the last pass are the steps that stay refused.
    report.skipped = [...new Set(report.skipped)];
    total = sumReports(total, report);
    if (!changedAny(report)) break;
  }
  return total;
}

// A dry run throws it, so its transaction rolls back.
class DryRun extends Error {}

// What a sync would bring, with no change to the dataset. The sync runs in a
// transaction that rolls back.
export function syncPreview(
  db: Database,
  there: SyncSource,
  choice: SyncChoice
): SyncReport {
  let report: SyncReport | null = null;
  try {
    db.transaction(() => {
      report = sync(db, there, choice, () => undefined);
      throw new DryRun();
    })();
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  return report!;
}

// The other dataset of a sync, with its media folder.
export type SyncFiles = SyncSource & { mediaDir: string };

// Makes the dataset the same as another dataset, with the files of its Photos.
// It first makes a backup of the database. Then it copies the files of the
// Photos there that the media folder here lacks. A Photo with no file in
// either folder does not come, and the report tells it in `skipped`.
export async function syncWithFiles(
  here: { db: Database; mediaDir: string },
  there: SyncFiles,
  choice: SyncChoice,
  changed: Changed
): Promise<SyncReport> {
  const { db } = here;
  backUp(db);
  let missing: PhotoData[] = [];
  if (choice.parts.includes('photos')) {
    missing = await copyPhotoFiles(there.photos, there.mediaDir, here.mediaDir);
  }
  const photos = there.photos.filter((p) => !missing.includes(p));
  const report = db.transaction(() =>
    sync(db, { ...there, photos }, choice, changed)
  )();
  const lost = missing.map((p) => `${photoName(p)}: no file`);
  return { ...report, skipped: [...report.skipped, ...lost] };
}
