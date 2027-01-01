// Compares an Entry with the tree (ADR-0033). It gives the changes that the
// dates and the place would make to the Facts of the owner, as the Entry pane
// lists them (shared/entries/offers). At the save, it does the ticked lines.
//
// The owner is the person or family of the Facts (shared/entries/owner). For a
// marriage, it is the family of the couple. The Citations of the groom and the
// bride both support its Facts, because the person panel shows the Citations of
// one person. A couple that is not a family yet has no Facts. It becomes a
// family at the save.

import type { Database } from 'bun:sqlite';

import type { createSupport } from '@/server/citations/support';
import type { Facts } from '@/server/facts/facts';
import { gedcomDate } from '@/shared/dates';
import { TREE_CHANGED } from '@/shared/entries/lock';
import { entryOffers, entryPlace, isLine } from '@/shared/entries/offers';
import type { Offer, OwnFact, Ticked } from '@/shared/entries/offers';
import { entryOwner } from '@/shared/entries/owner';
import type { EntryEvent, EntryFields, InEntry, Years } from '@/shared/types';

// The owner of the Facts of an Entry. This is a person, or the family where the
// person is a spouse (`familyId`). `familyId` is null for a couple that is not
// a family yet. `citing` gives the people whose Citations support the Facts.
interface Owner {
  personId: number;
  citing: number[];
  family: boolean;
  familyId: number | null;
}

// `coupleOf` gives the family where two people are a couple.
function ownerOf(
  event: EntryEvent | null,
  people: InEntry[],
  coupleOf: (a: number, b: number) => number | null
): Owner | null {
  const owner = entryOwner({ event, people });
  if (owner === null) return null;
  const [personId, bride] = owner;
  if (personId === undefined) return null;
  const of = { personId, citing: owner };
  if (bride === undefined) return { ...of, family: false, familyId: null };
  return { ...of, family: true, familyId: coupleOf(personId, bride) };
}

interface TreeDeps {
  facts: Facts;
  support: ReturnType<typeof createSupport>;
  // Each is null when it is not known.
  volumeWhere: (
    volumeId: string
  ) => Promise<{ parish: string | null; years: Years | null }>;
}

// `entryId` is set for an edited Entry.
interface EntryShape {
  volumeId: string;
  entryId?: number;
  event: EntryEvent | null;
  people: InEntry[];
  fields: EntryFields;
}

export interface Offered {
  offers: Offer[];
}

export function entryTree(
  db: Database,
  { facts, support, volumeWhere }: TreeDeps
) {
  const factsOf = db.prepare<OwnFact, [string, number]>(
    `SELECT id, tag, date_text AS date, place FROM facts
     WHERE scope_type = ? AND scope_id = ? ORDER BY id`
  );
  const couple = db.prepare<{ id: number }, [number, number]>(
    `SELECT id FROM families
     WHERE (husband_id = ?1 AND wife_id = ?2) OR (husband_id = ?2 AND wife_id = ?1)
     ORDER BY id LIMIT 1`
  );
  function coupleOf(a: number, b: number) {
    return couple.get(a, b)?.id ?? null;
  }

  const supportedBy = db.prepare<{ factId: number }, [number]>(
    `SELECT fc.fact_id AS factId FROM fact_citations fc
     JOIN citations c ON c.id = fc.citation_id WHERE c.entry_id = ?`
  );
  // The Facts that the edited Entry supports have a mark. A couple that is not
  // a family yet has no Facts.
  function ownFacts(owner: Owner, entryId?: number): OwnFact[] {
    const all = owner.family
      ? owner.familyId === null
        ? []
        : factsOf.all('family', owner.familyId)
      : factsOf.all('person', owner.personId);
    if (entryId === undefined) return all;
    const supported = new Set(supportedBy.all(entryId).map((r) => r.factId));
    return all.map((f) => ({ ...f, supported: supported.has(f.id) }));
  }
  const factRow = db.prepare<
    {
      type: string | null;
      address: string | null;
      value: string | null;
    },
    [number]
  >('SELECT type, address, value FROM facts WHERE id = ?');

  function typed(
    now: { date: string | null; place: string | null },
    kept: { type: string | null; address: string | null; value: string | null }
  ) {
    return {
      date: now.date === null ? '' : gedcomDate(now.date),
      place: now.place ?? '',
      address: kept.address ?? '',
      value: kept.value ?? '',
      type: kept.type ?? ''
    };
  }

  // Adds or changes the Fact of the line, or finds the Fact that agrees, and
  // gives its id. It throws if the Facts refuse. This undoes the save around
  // it.
  function factOf(owner: Owner, offer: Offer) {
    if (offer.action === 'support') return offer.factId;
    if (offer.action === 'add') {
      const empty = { type: null, address: null, value: null };
      const added = facts.add(owner.personId, {
        tag: offer.tag,
        familyId: owner.familyId,
        ...typed(offer.now, empty)
      });
      if (added === null || 'rejected' in added) {
        throw new Error(`The ${offer.tag} couldn't be added.`);
      }
      return added.id;
    }
    if (offer.action === 'change') {
      const kept = factRow.get(offer.factId)!;
      const edited = facts.edit(
        owner.personId,
        offer.factId,
        typed(offer.now, kept)
      );
      if (edited === null || 'rejected' in edited) {
        throw new Error(`The ${offer.tag} couldn't be changed.`);
      }
      return offer.factId;
    }
    return null;
  }

  // The Citations `cited` of the owner then support the Fact that the line
  // adds, changes or agrees with.
  function doLine(owner: Owner, cited: number[], offer: Offer) {
    const factId = factOf(owner, offer);
    if (factId === null) return;
    for (const id of cited) support.set(id, factId, true);
  }

  async function ownersOffers(entry: EntryShape, owner: Owner) {
    const { parish, years } = await volumeWhere(entry.volumeId);
    const place = entryPlace(entry.fields, parish);
    return entryOffers(
      entry.event,
      { fields: entry.fields, place, years },
      ownFacts(owner, entry.entryId)
    );
  }

  return {
    async offered(entry: EntryShape): Promise<Offered> {
      const owner = ownerOf(entry.event, entry.people, coupleOf);
      // An edit makes no family (ADR-0037). Thus a couple that is not a family
      // has no Facts to offer. The Entry pane tells this.
      const none =
        owner === null ||
        (owner.family &&
          owner.familyId === null &&
          entry.entryId !== undefined);
      return { offers: none ? [] : await ownersOffers(entry, owner) };
    },

    // The reason why the ticked lines cannot be done. A line is not offered
    // now, because the tree or the Entry changed after the listing. The result
    // is null when the lines can be done.
    tickRefusal({ offers }: Offered, ticked: Ticked[]) {
      return ticked.every((t) => offers.some((o) => isLine(o, t)))
        ? null
        : TREE_CHANGED;
    },

    // Does the ticked lines in the order of the list, each with its Changes,
    // for the saved Entry. The family that a marriage made is now its owner.
    // `citationOf` gives the Citation of the owner for the Entry. `citations`
    // gives the Citations that lose support. They stop to support a Fact when
    // its line is unticked and no ticked line changes it. This runs inside the
    // transaction of the save.
    doTicked(
      saved: { event: EntryEvent | null; people: InEntry[] },
      { offers }: Offered,
      ticked: Ticked[],
      cites: { citationOf: (personId: number) => number; citations: number[] }
    ) {
      const owner = ownerOf(saved.event, saved.people, coupleOf);
      if (owner === null) return;
      const cited = owner.citing.map(cites.citationOf);
      const done = offers.filter((o) => ticked.some((t) => isLine(o, t)));
      for (const offer of done) doLine(owner, cited, offer);
      for (const offer of offers) {
        if (offer.action !== 'support' || offer.kept !== true) continue;
        const { factId } = offer;
        if (done.some((o) => 'factId' in o && o.factId === factId)) continue;
        for (const id of cites.citations) support.set(id, factId, false);
      }
    }
  };
}
