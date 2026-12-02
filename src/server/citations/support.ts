// The Facts that a Citation supports (ADR-0022):
//
// - The Citation of a person supports the Facts of the person and of their
//   marriages.
// - The Citation of a family supports the Facts of the family.
// - The Citation of an Entry supports only the Facts of its owner (ADR-0037).
//   The owner of a baptism is the child. The owner of a marriage is the family
//   of the couple, through the Citation of either spouse. The owner of a burial
//   or a household line is its one person.
// - An Entry with no kind has no known owner. Its Citation uses the person rule
//   until a person chooses the kind. An Entry of a kind that the app does not
//   make, such as the MyHeritage 'Record', also uses the person rule.
//
// This is the only place of the rule. The Entry pane, the assistant and the
// import all use it. The Citation does not move. Support is a separate row,
// which goes with the Fact or the Citation.

import type { Database } from 'bun:sqlite';

import { factWords } from '@/common/facts';

import type { NewChange } from '../changes/changes';

// A Fact as a Change names it.
export interface SupportedFact {
  id: number;
  tag: string;
  type: string | null;
  date: string | null;
  place: string | null;
  address: string | null;
  value: string | null;
}

// The owner of a Fact, or of a Fact before a person adds it.
export interface FactScope {
  scope: 'person' | 'family';
  id: number;
}

export const NOT_OWNERS =
  "An entry's source supports only the facts of whom the entry is about: a baptism's child, a marriage's couple, a burial's or household line's one person.";

// An SQL condition that is true when Citation `c` can support a Fact of the
// scope that `t` and `s` give. The query joins the Entry `e`, if any. The
// Citation of a person can support the Facts of the person, or of a family
// where they are a spouse. The Citation of a family can support the Facts of
// the family. The Citation of an Entry can support only the Facts of its owner.
function maySupport(t: string, s: string) {
  const own = `(c.scope_type = 'person' AND ${t} = 'person' AND ${s} = c.scope_id)`;
  function spouse(also = '') {
    return `(c.scope_type = 'person' AND ${t} = 'family'
    AND EXISTS (SELECT 1 FROM families fam WHERE fam.id = ${s}
      AND c.scope_id IN (fam.husband_id, fam.wife_id) ${also}))`;
  }
  const couple = `AND EXISTS (SELECT 1 FROM citations o
    WHERE o.entry_id = c.entry_id AND o.id <> c.id
      AND o.role IN ('HUSB', 'WIFE')
      AND o.scope_id IN (fam.husband_id, fam.wife_id))`;
  const alone = `(SELECT COUNT(*) FROM citations o
    WHERE o.entry_id = c.entry_id) = 1`;
  return `(
    ((c.entry_id IS NULL OR e.event IS NULL
        OR e.event NOT IN ('CHR', 'MARR', 'BURI', 'RESI')) AND (${own} OR ${spouse()}
      OR (c.scope_type = 'family' AND ${t} = 'family' AND ${s} = c.scope_id)))
    OR (e.event = 'CHR' AND c.role = 'CHIL' AND ${own})
    OR (e.event = 'MARR' AND c.role IN ('HUSB', 'WIFE') AND ${spouse(couple)})
    OR (e.event IN ('BURI', 'RESI') AND ${own} AND ${alone})
  )`;
}

// The Citation as `maySupport` reads it.
const CITATION = 'citations c LEFT JOIN entries e ON e.id = c.entry_id';

// Finds support that the rule does not allow: a Citation of an Entry that
// supports a Fact of another person. A change of Role or kind before ADR-0037
// can make it. The import can also make it when it folds the copy of a Fact
// into the Citation of an Entry.
export function unownedSupport(db: Database) {
  return db
    .query<{ citationId: number; factId: number }, []>(
      `SELECT fc.citation_id AS citationId, fc.fact_id AS factId
       FROM fact_citations fc JOIN facts f ON f.id = fc.fact_id,
         ${CITATION}
       WHERE c.id = fc.citation_id AND c.entry_id IS NOT NULL
         AND NOT ${maySupport('f.scope_type', 'f.scope_id')}
       ORDER BY fc.citation_id, fc.fact_id`
    )
    .all();
}

// Removes support that the rule does not allow, and writes no Change. The
// import makes such support when it folds the copy of a citation into a
// Citation of an Entry of another owner, after it gathers the Entries.
export function dropUnownedSupport(db: Database) {
  const remove = db.prepare(
    'DELETE FROM fact_citations WHERE citation_id = ? AND fact_id = ?'
  );
  for (const { citationId, factId } of unownedSupport(db)) {
    remove.run(citationId, factId);
  }
}

// The person leaves the family as a spouse, so their Citations stop the support
// of its Facts.
export function leaveFamilySupport(
  db: Database,
  personId: number,
  familyId: number
) {
  db.run(
    `DELETE FROM fact_citations
     WHERE citation_id IN (SELECT id FROM citations
         WHERE scope_type = 'person' AND scope_id = ?1)
       AND fact_id IN (SELECT id FROM facts
         WHERE scope_type = 'family' AND scope_id = ?2)`,
    [personId, familyId]
  );
}

export function openSupport(db: Database) {
  const FACT = `f.id, f.tag, f.type, f.date_text AS date, f.place,
       f.address, f.value`;
  // The Fact, when the Citation can support it (`maySupport`).
  const ownFact = db.prepare<SupportedFact, [number, number]>(
    `SELECT ${FACT} FROM ${CITATION} JOIN facts f ON f.id = ?2
     WHERE c.id = ?1 AND ${maySupport('f.scope_type', 'f.scope_id')}`
  );
  // The Fact, when the Citation supports it, allowed or not. So the app can
  // remove support from before the rule as usual.
  const supportedFact = db.prepare<SupportedFact, [number, number]>(
    `SELECT ${FACT} FROM fact_citations fc JOIN facts f ON f.id = fc.fact_id
     WHERE fc.citation_id = ?1 AND fc.fact_id = ?2`
  );
  // True when the Citation can support a Fact of the scope.
  const mayOf = db.prepare<{ n: number }, [number, string, number]>(
    `SELECT 1 AS n FROM ${CITATION}
     WHERE c.id = ?1 AND ${maySupport('?2', '?3')}`
  );
  const has = db.prepare<{ n: number }, [number, number]>(
    'SELECT 1 AS n FROM fact_citations WHERE fact_id = ? AND citation_id = ?'
  );
  const insert = db.prepare<null, [number, number]>(
    'INSERT OR IGNORE INTO fact_citations (fact_id, citation_id) VALUES (?, ?)'
  );
  const remove = db.prepare<null, [number, number]>(
    'DELETE FROM fact_citations WHERE fact_id = ? AND citation_id = ?'
  );

  const entryOf = db.prepare<{ id: number }, [number]>(
    'SELECT entry_id AS id FROM citations WHERE id = ? AND entry_id IS NOT NULL'
  );

  return {
    // The Fact, when the Citation can support it. Else the result is null.
    factFor(citationId: number, factId: number) {
      return ownFact.get(citationId, factId);
    },

    // The Fact, when the Citation supports it, allowed or not.
    supportedFact(citationId: number, factId: number) {
      return supportedFact.get(citationId, factId);
    },

    // True when the Citation can support a Fact of the scope, for a Fact before
    // its add.
    mayOf(citationId: number, of: FactScope) {
      return mayOf.get(citationId, of.scope, of.id) !== null;
    },

    // True when the Citation cites an Entry.
    ofEntry(citationId: number) {
      return entryOf.get(citationId) !== null;
    },

    supports(citationId: number, factId: number) {
      return has.get(factId, citationId) !== null;
    },

    add(citationId: number, factId: number) {
      insert.run(factId, citationId);
    },

    remove(citationId: number, factId: number) {
      remove.run(factId, citationId);
    }
  };
}

// Makes the Citation of a person support their Facts, or stops it. Each change
// is a Change on the Citation.
export function createSupport(
  db: Database,
  changed: (change: NewChange) => void
) {
  const support = openSupport(db);
  const isPersons = db.prepare<{ id: number }, [number]>(
    "SELECT id FROM citations WHERE id = ? AND scope_type = 'person'"
  );
  const isFact = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM facts WHERE id = ?'
  );

  // The Fact for the new support, or for the stop. The app can always stop a
  // support. The result is false when the Citation is not of a person, or the
  // Fact is not of the person or their marriages, or the Fact does not exist.
  // The function refuses a Citation of an Entry and a Fact of another owner.
  function factToSet(citationId: number, factId: number, on: boolean) {
    if (isPersons.get(citationId) === null) return false;
    const fact =
      (on ? null : support.supportedFact(citationId, factId)) ??
      support.factFor(citationId, factId);
    if (fact !== null) return fact;
    const owners = on && support.ofEntry(citationId);
    return owners && isFact.get(factId) !== null
      ? { rejected: NOT_OWNERS }
      : false;
  }

  // Makes the Citation support the Fact, or stops it. The result is true on
  // success. It is false or a refusal, as `factToSet` gives.
  function set(
    citationId: number,
    factId: number,
    on: boolean
  ): boolean | { rejected: string } {
    const fact = factToSet(citationId, factId, on);
    if (fact === false || 'rejected' in fact) return fact;
    if (support.supports(citationId, factId) === on) return true;
    db.transaction(() => {
      if (on) support.add(citationId, factId);
      else support.remove(citationId, factId);
      changed({
        on: { citationId },
        what: {
          kind: 'support',
          did: on ? 'add' : 'remove',
          tag: fact.tag,
          fact: factWords(fact)
        }
      });
    })();
    return true;
  }

  // The reason that the Citation of an Entry cannot support a Fact of the scope
  // after its add. The result is null when it can, or when the Citation cites
  // no Entry.
  function refusal(citationId: number, of: FactScope) {
    if (!support.ofEntry(citationId)) return null;
    return support.mayOf(citationId, of) ? null : NOT_OWNERS;
  }

  return { set, refusal };
}
