// The sources, Entries and Citations of a sync. The sync makes the Citations of
// each twin here the same as the Citations of the person there, and the Facts
// that they support the same.
//
// - A source is the same source when it has the same title. An Entry is the
//   same Entry when it has the same place on the same Image (ADR-0026). Two
//   sources of one title pair in their order.
// - A Citation is the same Citation when it cites the same thing in the same
//   words. Else a Citation of the same source, Entry, page and Event takes the
//   words from there, and keeps its notes and links. Else the Citation goes,
//   or the new one comes. Each twin gets one Change that counts them.
// - A change of support goes through the rules of the app, with its Change.
//
// A person with no twin keeps their Citations, because the people part decides
// about that person. A source or an Entry here that is not there goes when no
// Citation uses it any more. The sync does not bring the notes of a source or a
// Citation, or the Citations of a family or a name. An edit of a source or an
// Entry has no Change.

import {
  CITATION_COLUMNS,
  citationRowWriter,
  createSupport,
  ENTRY_OWN,
  ENTRY_PLACE,
  readCitationRows,
  SOURCE_COLUMNS
} from '@/server/citations';
import type {
  CitationRow,
  CitationRows,
  CitationRowWriter,
  EntryRow
} from '@/server/citations';

import { pairFacts, sameFact } from './facts';
import { readTree } from './read';
import type { FactData } from './read';
import type { Run } from './run';

export { readCitationRows as readCitations };
export type CitationsData = CitationRows;

function placeOf(e: EntryRow) {
  return ENTRY_PLACE.map((k) => e[k]).join('|');
}

function same<K extends string>(
  a: Record<K, unknown>,
  b: Record<K, unknown>,
  columns: readonly K[]
) {
  return columns.every((k) => a[k] === b[k]);
}

// The id here of an id there, or null.
function idHere(ids: Map<number, number>, id: number | null) {
  return id === null ? null : (ids.get(id) ?? null);
}

// A list for each key, in order.
function groupBy<T, K>(items: T[], key: (t: T) => K) {
  const groups = new Map<K, T[]>();
  for (const t of items) {
    const list = groups.get(key(t)) ?? [];
    list.push(t);
    groups.set(key(t), list);
  }
  return groups;
}

// The id here of each source and each Entry there.
interface Matched {
  sources: Map<number, number>;
  entries: Map<number, number>;
}

function matchSources(
  run: Run,
  write: CitationRowWriter,
  there: CitationsData
) {
  const { report } = run;
  const here = readCitationRows(run.db);
  const matched: Matched = { sources: new Map(), entries: new Map() };
  const sourcesOf = groupBy(here.sources, (s) => s.title);
  for (const s of there.sources) {
    const had = sourcesOf.get(s.title)?.shift();
    if (had === undefined) {
      matched.sources.set(s.id, write.addSource(s));
      report.citations.sources += 1;
    } else {
      matched.sources.set(s.id, had.id);
      if (same(had, s, SOURCE_COLUMNS)) continue;
      write.editSource(had.id, s);
      report.citations.sources += 1;
    }
  }
  const entriesAt = groupBy(here.entries, placeOf);
  for (const e of there.entries) {
    const source = idHere(matched.sources, e.source_id);
    const had = entriesAt.get(placeOf(e))?.shift();
    if (had === undefined) {
      matched.entries.set(e.id, write.addEntry(e, source));
      report.citations.entries += 1;
    } else {
      matched.entries.set(e.id, had.id);
      if (had.source_id === source && same(had, e, ENTRY_OWN)) continue;
      write.editEntry(had.id, e, source);
      report.citations.entries += 1;
    }
  }
  return matched;
}

// What a Citation cites, in one string: the ids here of its source and its
// Entry, its page and its Event. With `words`, also its own columns.
function citedAs(
  c: CitationRow,
  at: { source: number | null; entry: number | null },
  words: boolean
) {
  return JSON.stringify([
    at.source,
    at.entry,
    c.page,
    c.event,
    ...(words ? CITATION_COLUMNS.map((k) => c[k]) : [])
  ]);
}

// The source and the Entry here of a Citation there.
function placeHere(matched: Matched, c: CitationRow) {
  return {
    source: idHere(matched.sources, c.source_id),
    entry: idHere(matched.entries, c.entry_id)
  };
}

interface Citing {
  write: CitationRowWriter;
  matched: Matched;
  // The id here of each Citation there. The sync fills it.
  citations: Map<number, number>;
}

// The first Citation in `free` that cites as `c` does, out of `free`.
function takeAlike(
  citing: Citing,
  free: CitationRow[],
  c: CitationRow,
  words: boolean
) {
  const cited = citedAs(c, placeHere(citing.matched, c), words);
  const at = free.findIndex(
    (f) =>
      citedAs(f, { source: f.source_id, entry: f.entry_id }, words) === cited
  );
  return at < 0 ? undefined : free.splice(at, 1)[0];
}

// Makes the Citations of one twin the same as there. The result counts the
// new, changed and removed Citations.
function citeTwin(
  citing: Citing,
  person: number,
  there: CitationRow[],
  here: CitationRow[]
) {
  const { write, matched, citations } = citing;
  const free = [...here];
  const counts = { added: 0, changed: 0, removed: 0 };
  const left: CitationRow[] = [];
  for (const c of there) {
    const had = takeAlike(citing, free, c, true);
    if (had === undefined) left.push(c);
    else {
      citations.set(c.id, had.id);
      if (had.sort_order !== c.sort_order) write.editCitation(had.id, c);
    }
  }
  for (const c of left) {
    const had = takeAlike(citing, free, c, false);
    if (had === undefined) {
      const at = { person, ...placeHere(matched, c) };
      citations.set(c.id, write.addCitation(c, at));
      counts.added += 1;
    } else {
      citations.set(c.id, had.id);
      write.editCitation(had.id, c);
      counts.changed += 1;
    }
  }
  for (const c of free) write.removeCitation(c.id);
  counts.removed = free.length;
  return counts;
}

// The id here of each Citation there on a twin.
function syncCited(
  run: Run,
  write: CitationRowWriter,
  there: CitationsData,
  matched: Matched
) {
  const { report } = run;
  const here = readCitationRows(run.db);
  const citing: Citing = {
    write,
    matched,
    citations: new Map()
  };
  const hereOf = groupBy(here.citations, (c) => c.person);
  const thereOf = groupBy(there.citations, (c) => c.person);
  for (const [t, h] of run.twins.persons) {
    const counts = citeTwin(
      citing,
      h,
      thereOf.get(t) ?? [],
      hereOf.get(h) ?? []
    );
    if (counts.added + counts.changed + counts.removed === 0) continue;
    report.citations.added += counts.added;
    report.citations.changed += counts.changed;
    report.citations.removed += counts.removed;
    run.changed({
      on: { personId: h },
      what: { kind: 'citations', from: report.from, ...counts }
    });
  }
  return citing.citations;
}

// The id here of each Fact there of a twin person or a twin family. Only a
// Fact that is the same in both counts.
function factsHere(run: Run) {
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

interface Support {
  fact: number;
  citation: number;
}

// The support of the Citations of twins becomes the same as there.
function syncSupport(
  run: Run,
  there: CitationsData,
  citations: Map<number, number>
) {
  const { report } = run;
  const support = createSupport(run.db, run.changed);
  const facts = factsHere(run);
  const wanted: Support[] = [];
  for (const s of there.supports) {
    const fact = facts.get(s.fact);
    const citation = citations.get(s.citation);
    if (fact !== undefined && citation !== undefined) {
      wanted.push({ fact, citation });
    }
  }
  const ofTwins = new Set(citations.values());
  const had = readCitationRows(run.db).supports.filter((s) =>
    ofTwins.has(s.citation)
  );
  function has(list: Support[], s: Support) {
    return list.some((o) => o.fact === s.fact && o.citation === s.citation);
  }
  function set(s: Support, on: boolean) {
    const done = support.set(s.citation, s.fact, on);
    if (done === true) report.citations.supports += 1;
    else report.skipped.push('A support of a Fact: the app refused it');
  }
  for (const s of wanted) if (!has(had, s)) set(s, true);
  for (const s of had) if (!has(wanted, s)) set(s, false);
}

export function syncCitations(run: Run, there: CitationsData) {
  const { report } = run;
  const write = citationRowWriter(run.db);
  const matched = matchSources(run, write, there);
  const citations = syncCited(run, write, there, matched);
  syncSupport(run, there, citations);
  const gone = write.removeUnused({
    sources: new Set(matched.sources.values()),
    entries: new Set(matched.entries.values())
  });
  report.citations.sources += gone.sources;
  report.citations.entries += gone.entries;
}
