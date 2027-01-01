// The module stores and deletes them, with the source record of their Volume.
// The app finds the source of a Volume by its own record: the xref that the app
// gave it, or its title and publisher. Nothing marks the source itself as made
// by the app.

import type { Database } from 'bun:sqlite';

import { dropUncitedEntries } from '@/server/common/database/records';
import { bookEvent } from '@/shared/entries/events';
import { sshyBookOf, viewerUrl } from '@/shared/image-address';
import type { Box, EntryEvent, InEntry } from '@/shared/types';

import { openAnnotations } from './annotations';
import { CITATIONS_READ, gatherEntries } from './entries';
import type { NewEntryAt } from './entries';
import { openEntries } from './entries/storage';
import type { Converting } from './references';

// The publisher of every Volume in Astia, and the location.
const PUBLISHER = 'Kansallisarkisto, Astia';
const SSHY_PUBLISHER = 'Suomen Sukuhistoriallinen Yhdistys, SSHY';

// The publisher of the source of the Volume.
export function publisherOf(volumeId: string) {
  return sshyBookOf(volumeId) === null ? PUBLISHER : SSHY_PUBLISHER;
}

// The title of the source of a Volume: the title of the archive, then the
// label, as for a cited book of an archive (ADR-0019). When the archive is not
// known, the title is only the label.
function volumeSourceTitle(volume: string, archive: string | null) {
  return archive === null ? volume : `${archive}, ${volume}`;
}

interface NewCitation {
  personId: number;
  volumeId: string;
  // The label of the Volume and the title of its archive. They give the title
  // of its source.
  volume: string;
  archive?: string | null;
  image: number;
  fileId: string;
  box: Box;
  text: string | null;
  role?: string | null;
  // When it is left out, the Book gives it.
  event?: EntryEvent | null;
}

type ArchiveOf = (volumeId: string) => Promise<string | null>;

// The Event and the Roles that an Entry pane gives to the Entry of a converted
// record.
interface Placed {
  event: EntryEvent;
  people: InEntry[];
}

export function openAppCitations(db: Database) {
  const annotations = openAnnotations(db);
  const entries = openEntries(db);
  // Finds the source of the Volume by its own record. This is the xref that the
  // app gave it. Else it is the title and the publisher, as for a source that
  // came back under another xref. The title must name its archive (ADR-0019),
  // because many parishes share a label. The query never uses the Citations of
  // the source, because they can cite a reference of another source (ADR-0016).
  const volumeSource = db.prepare<
    { id: number },
    [string, string | null, string]
  >(
    `SELECT id FROM sources
     WHERE xref = ?1 OR (?2 IS NOT NULL AND title = ?2 AND publisher = ?3)
     ORDER BY xref = ?1 DESC, id LIMIT 1`
  );
  const xrefTaken = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM sources WHERE xref = ?'
  );
  const insertSource = db.prepare(
    'INSERT INTO sources (xref, title, publisher) VALUES (?, ?, ?)'
  );
  const nextOrder = db.prepare<{ n: number }, [number]>(
    `SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM citations
     WHERE scope_type = 'person' AND scope_id = ?`
  );
  const rowOf = db.prepare<
    { entryId: number | null; sourceId: number | null },
    [number]
  >(
    `SELECT entry_id AS entryId, source_id AS sourceId
     FROM ${CITATIONS_READ} WHERE id = ?`
  );
  const linkedVolume = db.prepare<
    { volumeId: string; volume: string; fileId: string | null },
    [number]
  >(
    `SELECT link_volume_id AS volumeId, link_volume AS volume,
       link_file_id AS fileId
     FROM ${CITATIONS_READ} WHERE id = ? AND link_volume_id IS NOT NULL`
  );
  const personOf = db.prepare<{ personId: number }, [number]>(
    `SELECT scope_id AS personId FROM citations
     WHERE id = ? AND scope_type = 'person'`
  );
  // The page becomes the Astia address of the Image, which the Citation now
  // cites.
  const adopt = db.prepare(
    `UPDATE citations SET source_id = ?, page = COALESCE(?, page), text = ?,
       event = ?, role = ?
     WHERE id = ?`
  );
  // The Entry of a converted citation gets the location from the reference
  // (ADR-0039): its page number or the date of its Event. This does not occur
  // when another citation gave a value, or when the value was written there.
  const putBookPage = db.prepare(
    `UPDATE entries SET book_page = ?
     WHERE id = (SELECT entry_id FROM citations WHERE id = ?)
       AND book_page IS NULL`
  );
  const putDate = db.prepare(
    `UPDATE entries SET date = ?
     WHERE id = (SELECT entry_id FROM citations WHERE id = ?)
       AND date IS NULL`
  );
  const deleteNotes = db.prepare(
    "DELETE FROM notes WHERE owner_type = 'citation' AND owner_id = ?"
  );
  const deleteMedia = db.prepare(
    "DELETE FROM media_links WHERE scope_type = 'citation' AND scope_id = ?"
  );
  const deleteRow = db.prepare('DELETE FROM citations WHERE id = ?');
  // A Photo with the source as its Origin also keeps it (ADR-0044).
  const citedBy = db.prepare<{ id: number }, [number]>(
    `SELECT id FROM ${CITATIONS_READ} WHERE source_id = ?1
     UNION ALL SELECT id FROM media WHERE source_id = ?1 LIMIT 1`
  );
  const deleteSourceNotes = db.prepare(
    "DELETE FROM notes WHERE owner_type = 'source' AND owner_id = ?"
  );
  const deleteSource = db.prepare('DELETE FROM sources WHERE id = ?');

  // The first xref that the app gives the source of the Volume. No MyHeritage
  // export gives such an xref, so it never clashes with an imported source.
  function baseXref(volumeId: string) {
    return `@ASTIA_${volumeId.toUpperCase().replaceAll(/[^A-Z0-9]/g, '_')}@`;
  }

  function newXref(volumeId: string) {
    const base = baseXref(volumeId);
    for (let n = 1; ; n += 1) {
      const xref = n === 1 ? base : `${base.slice(0, -1)}_${n}@`;
      if (xrefTaken.get(xref) === null) return xref;
    }
  }

  // The Role in `people` of the person of the citation. A citation of a family
  // gets no Role.
  function roleIn(people: InEntry[], citationId: number) {
    const personId = personOf.get(citationId)?.personId;
    return people.find((p) => p.personId === personId)?.role ?? null;
  }

  function convertNow(
    rows: Converting[],
    archiveOf: (volumeId: string) => string | null,
    placed: Placed | undefined
  ) {
    return db.transaction(() => {
      for (const { id, text, role } of rows) {
        const at = linkedVolume.get(id);
        if (at === null) continue;
        const source = sourceOf(at.volumeId, at.volume, archiveOf(at.volumeId));
        // The app replaces the MyHeritage EVEN and ROLE, which are not GEDCOM
        // values (ADR-0016). The Entry pane gives the Event and the Roles.
        // Without a pane, the Book gives the Event, as for the first guess of a
        // new Entry.
        const page =
          at.fileId === null ? null : viewerUrl(at.volumeId, at.fileId);
        const event = placed?.event ?? bookEvent(at.volume);
        const cast = placed === undefined ? role : roleIn(placed.people, id);
        adopt.run(source, page, text, event, cast, id);
      }
      // Then every citation of the record cites one Entry.
      const made = gatherEntries(
        db,
        rows.map((r) => r.id),
        { roles: placed === undefined }
      );
      for (const { id, bookPage, date } of rows) {
        if (bookPage !== null) putBookPage.run(bookPage, id);
        if (date !== null) putDate.run(date, id);
      }
      return made;
    })();
  }

  // The source of the Volume, when the dataset has it. The result is null when
  // it has none.
  function knownSource(
    volumeId: string,
    volume: string,
    archive: string | null
  ) {
    const named = archive === null ? null : volumeSourceTitle(volume, archive);
    const publisher = publisherOf(volumeId);
    return volumeSource.get(baseXref(volumeId), named, publisher)?.id ?? null;
  }

  function sourceOf(volumeId: string, volume: string, archive: string | null) {
    const known = knownSource(volumeId, volume, archive);
    if (known !== null) return known;
    const title = volumeSourceTitle(volume, archive);
    const res = insertSource.run(
      newXref(volumeId),
      title,
      publisherOf(volumeId)
    );
    return Number(res.lastInsertRowid);
  }

  // Stores an Entry at the Box on an Image (ADR-0026), with the source of its
  // Volume, and gives its id.
  function entry(e: NewEntryAt) {
    return entries.create({
      sourceId: sourceOf(e.volumeId, e.volume, e.archive ?? null),
      page: viewerUrl(e.volumeId, e.fileId),
      event: e.event,
      text: e.text,
      volumeId: e.volumeId,
      volume: e.volume,
      image: e.image,
      fileId: e.fileId,
      box: e.box,
      fresh: e.fresh === true
    });
  }

  // It gives the id.
  function cite(entryId: number, personId: number, role: string | null) {
    return annotations.insert(
      {
        scopeType: 'person',
        scopeId: personId,
        sourceId: null,
        sortOrder: nextOrder.get(personId)!.n,
        page: null,
        event: null,
        role,
        quality: null,
        dataDate: null,
        text: null,
        entryId
      },
      { link: null }
    );
  }

  return {
    entry,
    cite,
    knownSource,

    create(c: NewCitation) {
      const event = c.event === undefined ? bookEvent(c.volume) : c.event;
      return db.transaction(() =>
        cite(entry({ ...c, event }), c.personId, c.role ?? null)
      )();
    },

    // Makes each converted citation a Citation of its Image (ADR-0016). It then
    // cites the source of its Volume, has the given text, and belongs to the
    // app. Its page, link and original page stay as the Conversion left them.
    // The archive from `archiveOf` names the source, when known (ADR-0019). The
    // import knows no archive, so it finds the source by its xref. The result
    // is the set of the new Entries of the converted citations.
    async convert(rows: Converting[], archiveOf?: ArchiveOf, placed?: Placed) {
      const archives = new Map<string, string | null>();
      for (const { id } of rows) {
        const at = linkedVolume.get(id);
        if (at === null || archives.has(at.volumeId)) continue;
        archives.set(at.volumeId, (await archiveOf?.(at.volumeId)) ?? null);
      }
      return convertNow(
        rows,
        (volumeId) => archives.get(volumeId) ?? null,
        placed
      );
    },

    // Deletes a Citation, imported or made in the app (ADR-0021), with its
    // notes and media links. The Record pin of a reference also goes. The
    // source of a Citation from the app also goes when nothing cites it. An
    // imported source belongs to the tree, so it stays. The result is false
    // when the Citation does not exist.
    remove(id: number) {
      const row = rowOf.get(id);
      if (row === null) return false;
      db.transaction(() => {
        deleteNotes.run(id);
        deleteMedia.run(id);
        deleteRow.run(id);
        dropUncitedEntries(db);
        const { sourceId } = row;
        if (
          row.entryId !== null &&
          sourceId !== null &&
          citedBy.get(sourceId) === null
        ) {
          deleteSourceNotes.run(sourceId);
          deleteSource.run(sourceId);
        }
      })();
      return true;
    }
  };
}
