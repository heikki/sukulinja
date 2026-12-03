// The Facts that a Citation supports (ADR-0022):
//
// - The Citation of a person supports the Facts of the person and of their
//   marriages.
// - The Citation of a family supports the Facts of the family.
// - The Citation of an Entry supports only the Facts of its owner (ADR-0037,
//   shared/entries/owner). For a marriage, these are the Facts of the family
//   of the couple, through the Citation of either spouse.
// - An Entry with no kind has no known owner. Its Citation uses the person rule
//   until a person chooses the kind. An Entry of a kind that the app does not
//   make, such as the MyHeritage 'Record', also uses the person rule.
//
// This is the only place of the rule of support. The Entry pane, the
// assistant and the import all use it. The Citation does not move. Support is
// a separate row, which goes with the Fact or the Citation.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { isEntryEvent } from '@/shared/entries/events';
import { entryOwner } from '@/shared/entries/owner';
import { factWords } from '@/shared/facts';
import type { InEntry } from '@/shared/types';

interface SupportedFact {
  id: number;
  tag: string;
  type: string | null;
  date: string | null;
  place: string | null;
  address: string | null;
  value: string | null;
}

export interface FactScope {
  scope: 'person' | 'family';
  id: number;
}

export const NOT_OWNERS =
  "An entry's source supports only the facts of whom the entry is about: a baptism's child, a marriage's couple, a burial's or household line's one person.";

// The scope of a Citation, and the kind and people of its Entry, if any.
interface Cited {
  scopeType: string;
  scopeId: number;
  entryId: number | null;
  event: string | null;
}

// The rule of support as a function of the database. `of` is the scope of the
// Fact. The Citation of a person can support the Facts of the person, or of a
// family where they are a spouse. The Citation of a family can support the
// Facts of the family. The Citation of an Entry can support only the Facts of
// its owner (shared/entries/owner).
function supportRule(db: Database) {
  const citation = db.prepare<Cited, [number]>(
    `SELECT c.scope_type AS scopeType, c.scope_id AS scopeId,
       c.entry_id AS entryId, e.event
     FROM citations c LEFT JOIN entries e ON e.id = c.entry_id
     WHERE c.id = ?`
  );
  const named = db.prepare<InEntry, [number]>(
    `SELECT scope_id AS personId, role FROM citations
     WHERE entry_id = ? AND scope_type = 'person' ORDER BY id`
  );
  const spouses = db.prepare<
    { husband: number | null; wife: number | null },
    [number]
  >('SELECT husband_id AS husband, wife_id AS wife FROM families WHERE id = ?');

  function spousesOf(familyId: number) {
    const family = spouses.get(familyId);
    return family === null ? [] : [family.husband, family.wife];
  }

  // The owner of a kind that the app makes. Another kind, such as the
  // MyHeritage 'Record', and no kind use the person rule.
  function ownerRule(c: Cited, of: FactScope) {
    if (c.entryId === null || !isEntryEvent(c.event)) return null;
    const owner = entryOwner({ event: c.event, people: named.all(c.entryId) });
    if (owner === null || c.scopeType !== 'person') return false;
    if (!owner.includes(c.scopeId)) return false;
    if (c.event !== 'MARR') return of.scope === 'person' && of.id === c.scopeId;
    const couple = spousesOf(of.id);
    return of.scope === 'family' && owner.every((p) => couple.includes(p));
  }

  return function may(citationId: number, of: FactScope) {
    const c = citation.get(citationId);
    if (c === null) return false;
    const owned = ownerRule(c, of);
    if (owned !== null) return owned;
    if (c.scopeType === 'family') {
      return of.scope === 'family' && of.id === c.scopeId;
    }
    if (of.scope === 'person') return of.id === c.scopeId;
    return spousesOf(of.id).includes(c.scopeId);
  };
}

// Finds support that the rule does not allow: a Citation of an Entry that
// supports a Fact of another person. A change of Role or kind before ADR-0037
// can make it. The import can also make it when it folds the copy of a Fact
// into the Citation of an Entry.
export function unownedSupport(db: Database) {
  const may = supportRule(db);
  return db
    .query<
      {
        citationId: number;
        factId: number;
        scope: 'person' | 'family';
        id: number;
      },
      []
    >(
      `SELECT fc.citation_id AS citationId, fc.fact_id AS factId,
         f.scope_type AS scope, f.scope_id AS id
       FROM fact_citations fc JOIN facts f ON f.id = fc.fact_id
         JOIN citations c ON c.id = fc.citation_id
       WHERE c.entry_id IS NOT NULL
       ORDER BY fc.citation_id, fc.fact_id`
    )
    .all()
    .filter(({ citationId, scope, id }) => !may(citationId, { scope, id }))
    .map(({ citationId, factId }) => ({ citationId, factId }));
}

// The import makes such support when it folds the copy of a citation into a
// Citation of an Entry of another owner, after it gathers the Entries.
export function dropUnownedSupport(db: Database) {
  const remove = db.prepare(
    'DELETE FROM fact_citations WHERE citation_id = ? AND fact_id = ?'
  );
  for (const { citationId, factId } of unownedSupport(db)) {
    remove.run(citationId, factId);
  }
}

export function openSupport(db: Database) {
  const may = supportRule(db);
  const FACT = `f.id, f.tag, f.type, f.date_text AS date, f.place,
       f.address, f.value`;
  const fact = db.prepare<
    SupportedFact & { scope: 'person' | 'family'; scopeId: number },
    [number]
  >(
    `SELECT ${FACT}, f.scope_type AS scope, f.scope_id AS scopeId
     FROM facts f WHERE f.id = ?`
  );
  // The Fact, when the Citation supports it, allowed or not. So the app can
  // remove support from before the rule as usual.
  const supportedFact = db.prepare<SupportedFact, [number, number]>(
    `SELECT ${FACT} FROM fact_citations fc JOIN facts f ON f.id = fc.fact_id
     WHERE fc.citation_id = ?1 AND fc.fact_id = ?2`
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
    factFor(citationId: number, factId: number): SupportedFact | null {
      const found = fact.get(factId);
      if (found === null) return null;
      const { scope, scopeId, ...words } = found;
      return may(citationId, { scope, id: scopeId }) ? words : null;
    },

    supportedFact(citationId: number, factId: number) {
      return supportedFact.get(citationId, factId);
    },

    mayOf(citationId: number, of: FactScope) {
      return may(citationId, of);
    },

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

// Each change is a Change on the Citation.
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

  // The app can always stop a support. The result is false when the Citation is
  // not of a person, or the Fact is not of the person or their marriages, or
  // the Fact does not exist. The function refuses a Citation of an Entry and a
  // Fact of another owner.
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

  // The result is true on success. It is false or a refusal, as `factToSet`
  // gives.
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

  // The result is null when it can, or when the Citation cites no Entry.
  function refusal(citationId: number, of: FactScope) {
    if (!support.ofEntry(citationId)) return null;
    return support.mayOf(citationId, of) ? null : NOT_OWNERS;
  }

  return { set, refusal };
}
