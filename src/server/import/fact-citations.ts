// Reads the citations of a Fact in GEDCOM as support by the citations of its
// owner (ADR-0022). GEDCOM repeats a citation under each Fact that it supports,
// so the export writes a copy there.
//
// When the `SOUR` of a Fact is the same as a citation of its person or family,
// it becomes support by that Citation. When there is no such twin, the `SOUR`
// becomes a Citation of the owner of the Fact, after the other Citations of the
// owner, and it supports the Fact. For a Fact of a family, the search looks in
// the citations of the family, then of its spouses.

import type { Database } from 'bun:sqlite';

import { openSupport } from '../citations';
import type { GedNode } from '../gedcom/parser';

// The lines that identify a copy under a Fact: its origin lines. The copy also
// repeats its image and Box (OBJE), but other programs can leave them out. The
// copy does not repeat its notes and media.
const REPEATED = new Set(['PAGE', 'DATA', 'EVEN', 'QUAY']);

function linesOf(node: GedNode): unknown {
  return [node.tag, node.value ?? null, node.children.map(linesOf)];
}

// The citation as written, to find the twin of a copy.
export function citationKey(sour: GedNode) {
  return JSON.stringify([
    sour.value ?? null,
    sour.children.filter((c) => REPEATED.has(c.tag)).map(linesOf)
  ]);
}

interface Owner {
  scope: 'person' | 'family';
  id: number;
}

// Stores one citation of the owner with the given sort order, and gives its id.
type StoreCitation = (sour: GedNode, owner: Owner, sortOrder: number) => number;

// Marks a line and all lines under it as read. A copy that becomes support has
// no more data than its twin.
function useAll(use: (node: GedNode) => void, node: GedNode) {
  use(node);
  for (const child of node.children) useAll(use, child);
}

export function factCitations(db: Database, use: (node: GedNode) => void) {
  const support = openSupport(db);
  const ownerOf = db.prepare<
    {
      scope: 'person' | 'family';
      id: number;
      husband: number | null;
      wife: number | null;
    },
    [number]
  >(
    `SELECT f.scope_type AS scope, f.scope_id AS id,
       fam.husband_id AS husband, fam.wife_id AS wife
     FROM facts f
     LEFT JOIN families fam ON f.scope_type = 'family' AND fam.id = f.scope_id
     WHERE f.id = ?`
  );
  const nextOrder = db.prepare<{ next: number }, [string, number]>(
    `SELECT COALESCE(MAX(sort_order) + 1, 0) AS next FROM citations
     WHERE scope_type = ? AND scope_id = ?`
  );
  // The citations of the owners as written, by owner, in their order.
  const owned = new Map<string, Array<{ key: string; id: number }>>();
  const deferred: Array<{ factId: number; sours: GedNode[] }> = [];

  function ownedBy(scope: string, id: number | null) {
    return id === null ? [] : (owned.get(`${scope} ${id}`) ?? []);
  }

  return {
    // Records a stored citation of a person or family, as written.
    owns(owner: Owner, sour: GedNode, citationId: number) {
      const at = `${owner.scope} ${owner.id}`;
      const list = owned.get(at) ?? [];
      list.push({ key: citationKey(sour), id: citationId });
      owned.set(at, list);
    },

    // Keeps the citations of a Fact until the import reads every record,
    // because the citations of its owner can come after it.
    defer(factId: number, sours: GedNode[]) {
      if (sours.length > 0) deferred.push({ factId, sours });
    },

    // Changes the citations of each Fact into support, or into Citations of its
    // owner. The result is the number of new Citations.
    fold(store: StoreCitation) {
      let made = 0;
      for (const { factId, sours } of deferred) {
        const owner = ownerOf.get(factId);
        if (owner === null) continue;
        const candidates = [
          ...ownedBy(owner.scope, owner.id),
          ...(owner.scope === 'family'
            ? [
                ...ownedBy('person', owner.husband),
                ...ownedBy('person', owner.wife)
              ]
            : [])
        ];
        for (const sour of sours) {
          const key = citationKey(sour);
          const twin = candidates.find(
            (c) => c.key === key && !support.supports(c.id, factId)
          );
          if (twin !== undefined) {
            support.add(twin.id, factId);
            useAll(use, sour);
            continue;
          }
          const at = { scope: owner.scope, id: owner.id };
          const { next } = nextOrder.get(at.scope, at.id)!;
          support.add(store(sour, at, next), factId);
          made += 1;
        }
      }
      return made;
    }
  };
}
