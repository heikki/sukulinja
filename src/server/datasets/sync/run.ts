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

import { factWriter, pairFacts, sameFact } from './facts';
import type { Twins } from './match';
import { readTree } from './read';
import type { FactData, PersonData, TreeData } from './read';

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
    photos: { added: 0, removed: 0, links: 0 },
    tags: { added: 0, changed: 0, removed: 0 },
    notes: { added: 0, removed: 0 },
    citations: {
      added: 0,
      changed: 0,
      removed: 0,
      supports: 0,
      sources: 0,
      entries: 0
    },
    families: 0,
    links: 0,
    paired: 0,
    apart: 0,
    skipped: []
  };
}

const GROUPS = ['facts', 'notes', 'photos', 'tags', 'citations'] as const;

// True when the report tells a change. `paired` is not a change here, because
// the sync only writes a UID for it.
export function changedAny(r: SyncReport) {
  const counts = GROUPS.flatMap((g) => Object.values(r[g]));
  const sum = [r.added.length, r.removed.length, r.names, r.families, r.links]
    .concat(counts)
    .reduce((a, n) => a + n, 0);
  return sum > 0;
}

function sumOf<T extends Record<string, number>>(a: T, b: T): T {
  const sums = Object.entries(a).map(([k, n]) => [k, n + (b[k] ?? 0)]);
  return Object.fromEntries(sums) as T;
}

// The counts and people of both reports together. `apart` and `skipped` come
// from `b`, the later report.
export function sumReports(a: SyncReport, b: SyncReport): SyncReport {
  return {
    ...b,
    added: [...a.added, ...b.added],
    removed: [...a.removed, ...b.removed],
    names: a.names + b.names,
    families: a.families + b.families,
    links: a.links + b.links,
    paired: a.paired + b.paired,
    facts: sumOf(a.facts, b.facts),
    photos: sumOf(a.photos, b.photos),
    tags: sumOf(a.tags, b.tags),
    notes: sumOf(a.notes, b.notes),
    citations: sumOf(a.citations, b.citations)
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

// The id here of each Fact there of a twin person or a twin family. Only a
// Fact that is the same in both counts. It reads the Facts here again, because
// a step before it can change them.
export function factTwins(run: Run) {
  const now = readTree(run.db);
  const facts = new Map<number, number>();
  function pair(there: FactData[] | undefined, here: FactData[] | undefined) {
    for (const [t, h] of pairFacts(there ?? [], here ?? []).pairs) {
      if (sameFact(t, h)) facts.set(t.id, h.id);
    }
  }
  for (const [t, h] of run.twins.persons) {
    pair(run.there.persons.get(t)?.facts, now.persons.get(h)?.facts);
  }
  for (const [t, h] of run.twins.families) {
    pair(run.there.families.get(t)?.facts, now.families.get(h)?.facts);
  }
  return facts;
}
