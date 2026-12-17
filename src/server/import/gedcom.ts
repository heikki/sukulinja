import type { Database } from 'bun:sqlite';

import {
  dropUnownedSupport,
  gatherEntries,
  openAnnotations,
  putBookPages,
  putEntryFields
} from '@/server/citations';
import { bookPageOf, pageOf } from '@/server/gedcom/astia-links';
import { objectRecords, unlinkedPhotos } from '@/server/gedcom/media-refs';
import { parseName } from '@/server/gedcom/names';
import { findChildren, toInt } from '@/server/gedcom/parser';
import type { GedNode } from '@/server/gedcom/parser';
import {
  FAMILY_FACT_TAGS,
  HEADER_META,
  NAME_PIECE_TAGS,
  PERSON_FACT_TAGS
} from '@/server/gedcom/tags';
import {
  gedcom7Date,
  gedcom7Quality,
  languageTag
} from '@/server/gedcom/values';

import { entryNotesReader } from './entry-notes';
import { factCitations } from './fact-citations';
import { factImporter } from './facts';
import { annotationReader } from './links';
import { mediaLinker } from './media';
import type { MediaResolver } from './media';
import { importStatements } from './statements';
import type { Scope } from './statements';
import { isEmptyLine, lineReader } from './unstored';
import type { Unstored } from './unstored';

export type { Unstored } from './unstored';

export interface ImportStats {
  persons: number;
  families: number;
  names: number;
  facts: number;
  media: number;
  mediaLinks: number;
  familyChildren: number;
  sources: number;
  citations: number;
  notes: number;
  newUids: number;
  // The count does not include program-specific `_` lines.
  unstored: Unstored[];
}

function hasXref(root: GedNode): root is GedNode & { xref: string } {
  return root.xref !== undefined && root.xref !== '';
}

const POINTER_RE = /^@[^@]+@$/;

function isPointer(value: string | undefined) {
  return POINTER_RE.test(value ?? '');
}

type NoteOwner =
  | 'person'
  | 'family'
  | 'fact'
  | 'place'
  | 'name'
  | 'source'
  | 'citation'
  | 'association';

type CitationScope = Scope | 'fact' | 'name' | 'note' | 'shared_note';

export function importGedcom(
  db: Database,
  roots: GedNode[],
  mediaResolver: MediaResolver
): ImportStats {
  const personXrefs = new Map<string, number>();
  const familyXrefs = new Map<string, number>();
  const sourceXrefs = new Map<string, number>();
  // The sources with a title, which can be the Origin of a Photo.
  const originXrefs = new Map<string, number>();
  const sharedNoteXrefs = new Map<string, number>();
  const repositoryXrefs = new Map<string, number>();
  const stats: ImportStats = {
    persons: 0,
    families: 0,
    names: 0,
    facts: 0,
    media: 0,
    mediaLinks: 0,
    familyChildren: 0,
    sources: 0,
    citations: 0,
    notes: 0,
    newUids: 0,
    unstored: []
  };

  // Records each stored line, so the import can list the other lines.
  const lines = lineReader();
  const { take, takeAll, takeValue } = lines;

  // It is the PHRASE when GEDCOM 7 gives one for a value that the enumeration
  // does not have.
  function enumValue(node: GedNode | undefined) {
    if (node === undefined) return null;
    return takeValue(node, 'PHRASE') ?? node.value ?? null;
  }

  const sql = importStatements(db);
  const { importMediaLinks, importUnlinkedPhotos, putTimeline } = mediaLinker({
    sql,
    lines,
    count: (kind) => {
      stats[kind] += 1;
    },
    resolve: mediaResolver,
    records: objectRecords(roots),
    origins: originXrefs,
    noteTextOf
  });

  const { importFacts, importAddress } = factImporter({
    sql,
    lines,
    count: () => {
      stats.facts += 1;
    },
    importNotes,
    importCitations,
    importMediaLinks
  });

  const citationRows = openAnnotations(db);
  const factSours = factCitations(db, lines.use);
  const readAnnotation = annotationReader(roots, lines);
  const entryNotes = entryNotesReader(lines);
  // The book page from the PAGE text of each citation (ADR-0039), by its id.
  const bookPages = new Map<number, number>();

  // The UID of a record, or a new UID. Only a UID reliably identifies a person
  // from one file to the next (ADR-0013).
  function uidOf(root: GedNode) {
    const uid = takeValue(root, 'UID');
    if (uid === null) stats.newUids += 1;
    return uid ?? crypto.randomUUID();
  }

  function changeOf(root: GedNode) {
    const chan = take(root, 'CHAN');
    const date = chan === undefined ? undefined : take(chan, 'DATE');
    return {
      $change_date: date?.value ?? null,
      $change_time: takeValue(date, 'TIME')
    };
  }

  function importHeader(head: GedNode) {
    for (const [path, key] of HEADER_META) {
      let node: GedNode | undefined = head;
      for (const tag of path) {
        node = node === undefined ? node : take(node, tag);
      }
      if (node?.value !== undefined) {
        const value = key === 'language' ? languageTag(node.value) : node.value;
        sql.insertMeta.run({ $key: key, $value: value });
      }
    }
  }

  // The records that others point to come first, so a pointer always finds its
  // target. These are people, families, sources, repositories and shared notes.
  const creators: Partial<
    Record<string, (root: GedNode & { xref: string }) => void>
  > = {
    INDI: createPerson,
    FAM: createFamily,
    SOUR: createSource,
    REPO: createRepository,
    NOTE: createSharedNote,
    SNOTE: createSharedNote,
    SUBM: createSubmitter
  };

  function createRecord(root: GedNode): void {
    if (hasXref(root)) creators[root.tag]?.(root);
  }

  function createPerson(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const res = sql.insertPerson.run({
      $xref: root.xref,
      $uid: uidOf(root),
      $sex: takeValue(root, 'SEX'),
      ...change
    });
    personXrefs.set(root.xref, Number(res.lastInsertRowid));
    stats.persons += 1;
  }

  function createFamily(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const res = sql.insertFamily.run({
      $xref: root.xref,
      $uid: uidOf(root),
      ...change
    });
    familyXrefs.set(root.xref, Number(res.lastInsertRowid));
    stats.families += 1;
  }

  function createRepository(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const res = sql.insertRepository.run({
      $xref: root.xref,
      $name: takeValue(root, 'NAME'),
      $phone: takeValue(root, 'PHON'),
      ...change
    });
    const repoId = Number(res.lastInsertRowid);
    repositoryXrefs.set(root.xref, repoId);
    importAddress(root, 'repository', repoId);
  }

  function createSharedNote(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const res = sql.insertSharedNote.run({
      $xref: root.xref,
      $text: root.value ?? '',
      ...change
    });
    sharedNoteXrefs.set(root.xref, Number(res.lastInsertRowid));
  }

  function createSource(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const data = take(root, 'DATA');
    const title = takeValue(root, 'TITL');
    const res = sql.insertSource.run({
      $xref: root.xref,
      $title: title,
      $author: takeValue(root, 'AUTH'),
      $publisher: takeValue(root, 'PUBL'),
      $text: takeValue(root, 'TEXT'),
      $data_events: takeValue(data, 'EVEN'),
      ...change
    });
    sourceXrefs.set(root.xref, Number(res.lastInsertRowid));
    // The person names an Origin by its title (ADR-0044).
    if (title !== null && title.trim() !== '') {
      originXrefs.set(root.xref, Number(res.lastInsertRowid));
    }
    stats.sources += 1;
  }

  function createSubmitter(root: GedNode & { xref: string }) {
    lines.use(root);
    const change = changeOf(root);
    const res = sql.insertSubmitter.run({
      $xref: root.xref,
      $name: takeValue(root, 'NAME'),
      $phone: takeValue(root, 'PHON'),
      $email: takeValue(root, 'EMAIL'),
      $website: takeValue(root, 'WWW'),
      ...change
    });
    importAddress(root, 'submitter', Number(res.lastInsertRowid));
  }

  function populateRecord(root: GedNode): void {
    if (root.tag === 'HEAD') {
      importHeader(root);
      return;
    }
    if (!hasXref(root)) return;
    if (root.tag === 'INDI') {
      importPersonDetails(root, personXrefs.get(root.xref)!);
    } else if (root.tag === 'FAM') {
      importFamilyDetails(root, familyXrefs.get(root.xref)!);
    } else if (root.tag === 'SOUR') {
      importSourceDetails(root, sourceXrefs.get(root.xref)!);
    } else if (root.tag === 'NOTE' || root.tag === 'SNOTE') {
      const noteId = sharedNoteXrefs.get(root.xref)!;
      importCitations(root, 'shared_note', noteId);
    }
  }

  function importSourceDetails(root: GedNode, sourceId: number) {
    let order = 0;
    for (const repo of findChildren(root, 'REPO')) {
      const repoId = repositoryXrefs.get(repo.value ?? '');
      if (repoId === undefined) continue;
      lines.use(repo);
      sql.insertSourceRepository.run({
        $source_id: sourceId,
        $repository_id: repoId,
        $sort_order: order++
      });
    }
    importNotes(root, 'source', sourceId);
  }

  // The NOTE and SNOTE lines under a line. `shared` is the id of the shared
  // note that a line points to, or null for a written-out note. The result
  // skips a pointer to an unknown shared note.
  function notesUnder(node: GedNode) {
    return node.children.flatMap((note) => {
      if (note.tag !== 'NOTE' && note.tag !== 'SNOTE') return [];
      const shared = isPointer(note.value)
        ? sharedNoteXrefs.get(note.value!)
        : null;
      if (shared === undefined) return [];
      lines.use(note);
      return [{ note, shared }];
    });
  }

  // A written-out note gets its own citations.
  function importNotes(node: GedNode, owner: NoteOwner, ownerId: number) {
    let order = 0;
    for (const { note, shared } of notesUnder(node)) {
      if (shared === null && isEmptyLine(note)) continue;
      const res = sql.insertNote.run({
        $owner_type: owner,
        $owner_id: ownerId,
        $text: shared === null ? (note.value ?? '') : null,
        $shared_note_id: shared,
        $sort_order: order++
      });
      if (shared === null) {
        importCitations(note, 'note', Number(res.lastInsertRowid));
      }
      stats.notes += 1;
    }
  }

  // The text of the notes under a line, one after the other, for a Photo
  // (ADR-0045). A Citation of a note has no place to go.
  function noteTextOf(node: GedNode) {
    const said = notesUnder(node).flatMap(({ note, shared }) => {
      const text =
        shared === null
          ? (note.value ?? '')
          : sql.sharedNoteText.get(shared)!.text;
      return text.trim() === '' ? [] : [text];
    });
    return said.length === 0 ? null : said.join('\n\n');
  }

  function importName(name: GedNode, personId: number, order: number) {
    const full = name.value ?? '';
    const parts = parseName(full);
    const res = sql.insertName.run({
      $person_id: personId,
      $full_text: full,
      $given: parts.given,
      $surname: parts.surname,
      $suffix: parts.suffix,
      $name_type: enumValue(take(name, 'TYPE')),
      $sort_order: order
    });
    const nameId = Number(res.lastInsertRowid);
    let pieceOrder = 0;
    for (const piece of name.children) {
      if (!NAME_PIECE_TAGS.includes(piece.tag)) continue;
      lines.use(piece);
      if (isEmptyLine(piece)) continue;
      sql.insertNamePiece.run({
        $name_id: nameId,
        $tag: piece.tag,
        $value: piece.value ?? '',
        $sort_order: pieceOrder++
      });
    }
    importNotes(name, 'name', nameId);
    importCitations(name, 'name', nameId);
    stats.names += 1;
  }

  // GEDCOM 7 requires the ROLE of an association. A bare OTHER has no data.
  function relationOf(role: GedNode | undefined) {
    const value = enumValue(role);
    return value === 'OTHER' ? null : value;
  }

  function importAssociations(root: GedNode, personId: number) {
    let order = 0;
    for (const asso of findChildren(root, 'ASSO')) {
      const associateId = personXrefs.get(asso.value ?? '');
      if (associateId === undefined) continue;
      lines.use(asso);
      const res = sql.insertAssociation.run({
        $person_id: personId,
        $associate_id: associateId,
        $relation: takeValue(asso, 'RELA') ?? relationOf(take(asso, 'ROLE')),
        $sort_order: order++
      });
      importNotes(asso, 'association', Number(res.lastInsertRowid));
    }
  }

  function importPersonDetails(root: GedNode, personId: number): void {
    let nameOrder = 0;
    for (const name of takeAll(root, 'NAME')) {
      if (!isEmptyLine(name)) importName(name, personId, nameOrder++);
    }
    importFacts(root, 'person', personId, PERSON_FACT_TAGS);

    // The import reads the families of a person from the HUSB, WIFE and CHIL of
    // the FAM records. So these back pointers have no more data.
    takeAll(root, 'FAMC');
    takeAll(root, 'FAMS');
    // RIN repeats the xref of the record.
    takeAll(root, 'RIN');

    importAssociations(root, personId);
    importNotes(root, 'person', personId);
    importCitations(root, 'person', personId);
    importMediaLinks(root, 'person', personId);
  }

  function resolveParentId(xref: string | null) {
    if (xref === null) return null;
    return personXrefs.get(xref) ?? null;
  }

  function importFamilyDetails(root: GedNode, familyId: number): void {
    const husbandId = resolveParentId(takeValue(root, 'HUSB'));
    const wifeId = resolveParentId(takeValue(root, 'WIFE'));
    sql.updateFamily.run({
      $husband_id: husbandId,
      $wife_id: wifeId,
      $id: familyId
    });

    let childOrder = 0;
    for (const ch of takeAll(root, 'CHIL')) {
      const childId = personXrefs.get(ch.value ?? '');
      if (childId === undefined) continue;
      const res = sql.insertFamilyChild.run({
        $family_id: familyId,
        $person_id: childId,
        $sort_order: childOrder
      });
      if (res.changes === 0) continue;
      childOrder += 1;
      stats.familyChildren += 1;
    }

    importFacts(root, 'family', familyId, FAMILY_FACT_TAGS);
    takeAll(root, 'RIN');
    importNotes(root, 'family', familyId);
    importCitations(root, 'family', familyId);
    importMediaLinks(root, 'family', familyId);
  }

  // A citation points to a source record (`SOUR @S1@`), or it describes its
  // source inline (`SOUR <text>`). When there is no DATA/TEXT, the inline text
  // replaces it.
  function readCitation(sour: GedNode) {
    const pointer = isPointer(sour.value);
    const data = take(sour, 'DATA');
    const event = take(sour, 'EVEN');
    return {
      sourceId: pointer ? (sourceXrefs.get(sour.value!) ?? null) : null,
      page: takeValue(sour, 'PAGE'),
      event: enumValue(event),
      role: enumValue(event === undefined ? undefined : take(event, 'ROLE')),
      quality: gedcom7Quality(toInt(takeValue(sour, 'QUAY') ?? undefined)),
      dataDate: gedcom7Date(takeValue(data, 'DATE')),
      text: takeValue(data, 'TEXT') ?? (pointer ? null : (sour.value ?? null))
    };
  }

  function importCitation(
    sour: GedNode,
    scope: CitationScope,
    scopeId: number,
    sortOrder: number
  ) {
    const annotation = readAnnotation(sour);
    const said = entryNotes.read(sour);
    const c = readCitation(sour);
    // The PAGE text of a Citation of an Image gives back its page (ADR-0019).
    const page = pageOf(c.page, annotation.link);
    const citationId = citationRows.insert(
      { scopeType: scope, scopeId, sortOrder, ...c, page },
      annotation
    );
    entryNotes.keep(citationId, said);
    const bookPage = bookPageOf(c.page, annotation.link);
    if (bookPage !== null) bookPages.set(citationId, bookPage);
    importNotes(sour, 'citation', citationId);
    importMediaLinks(sour, 'citation', citationId);
    stats.citations += 1;
    return citationId;
  }

  // The citations of a Fact wait for every record. Then they become support by
  // the citations of its owner (ADR-0022).
  function importCitations(
    holder: GedNode,
    scope: CitationScope,
    scopeId: number
  ) {
    const sours = takeAll(holder, 'SOUR');
    if (scope === 'fact') {
      factSours.defer(scopeId, sours);
      return;
    }
    sours.forEach((sour, i) => {
      const id = importCitation(sour, scope, scopeId, i);
      if (scope === 'person' || scope === 'family') {
        factSours.owns({ scope, id: scopeId }, sour, id);
      }
    });
  }

  const tx = db.transaction(() => {
    for (const root of roots) createRecord(root);
    for (const root of roots) populateRecord(root);
    importUnlinkedPhotos(unlinkedPhotos(roots));
    factSours.fold((sour, owner, sortOrder) =>
      importCitation(sour, owner.scope, owner.id, sortOrder)
    );
    // A Citation can link a Photo too, so the Timeline comes after them.
    putTimeline();
    // The Citations of the app for one entry cite one Entry (ADR-0026).
    gatherEntries(db);
    putEntryFields(db, entryNotes.said());
    // This comes after the fields, which have no page. The PAGE gives the page.
    putBookPages(db, bookPages);
    // A Citation of an Entry supports only the Facts of its owner (ADR-0037).
    dropUnownedSupport(db);
  });

  tx();
  stats.unstored = lines.unstored(roots);
  return stats;
}
