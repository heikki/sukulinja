// The state of one pass of a sync: both trees, the twins, the report, and the
// services of the app that write here. The steps of a sync share it.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { createFacts } from '@/server/facts/facts';
import { createDeletion } from '@/server/persons/delete';
import { createMove } from '@/server/persons/move';
import { plainName, SEXES } from '@/server/persons/names';
import { createPersons } from '@/server/persons/persons';
import { createRecords } from '@/server/persons/records';
import { createUnlink } from '@/server/persons/unlink';
import type { Sex, SyncReport } from '@/shared/types';

import { factWriter } from './facts';
import type { Twins } from './match';
import type { PersonData, TreeData } from './read';

export function nameOf(p: Pick<PersonData, 'given' | 'surname'>) {
  const name = plainName(`${p.given ?? ''} ${p.surname ?? ''}`);
  return name === '' ? '(no name)' : name;
}

// The sex from there, or `fallback` when there is no GEDCOM sex there.
export function sexOf(p: PersonData, fallback: string | null): Sex {
  if (SEXES.has(p.sex ?? '')) return p.sex as Sex;
  return SEXES.has(fallback ?? '') ? (fallback as Sex) : 'U';
}

export function emptyReport(from: string): SyncReport {
  return {
    from,
    added: [],
    removed: [],
    names: 0,
    facts: { added: 0, changed: 0, removed: 0 },
    families: 0,
    links: 0,
    paired: 0,
    apart: 0,
    skipped: []
  };
}

interface Pass {
  db: Database;
  there: TreeData;
  here: TreeData;
  twins: Twins;
  report: SyncReport;
  changed: (change: NewChange) => void;
}

export function openRun(pass: Pass) {
  const { db, changed } = pass;
  return {
    ...pass,
    facts: factWriter(db, changed),
    factRemoval: createFacts(db, changed),
    persons: createPersons(db, changed),
    records: createRecords(db),
    deletion: createDeletion(db, changed),
    unlinking: createUnlink(db, changed),
    moving: createMove(db, changed)
  };
}

export type Run = ReturnType<typeof openRun>;
