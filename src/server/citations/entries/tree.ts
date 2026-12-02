// Compares an Entry with the tree (ADR-0033). It gives the changes that the
// dates and the place would make to the Facts of the owner, as the Entry pane
// lists them (common/entry-offers). At the save, it does the ticked lines.
//
// The owner is the person or family of the Facts. This is the child of a
// baptism, or the one person of a burial or a household line. For a marriage,
// it is the family of the couple, through the groom. A couple that is not a
// family yet has no Facts. It becomes a family at the save.

import type { Database } from 'bun:sqlite';

import { gedcomDate } from '@/common/dates';
import type { EntryEvent, EntryFields } from '@/common/entry-events';
import { TREE_CHANGED } from '@/common/entry-lock';
import { entryOffers, entryPlace, isLine } from '@/common/entry-offers';
import type { Offer, OwnFact, Ticked } from '@/common/entry-offers';
import type { InEntry } from '@/common/operations';
import type { Years } from '@/common/types';

import type { Facts } from '../../facts/facts';
import type { createSupport } from '../support';

// The owner of the Facts of an Entry. This is a person, or the family where the
// person is a spouse (`familyId`). `familyId` is null for a couple that is not
// a family yet.
export interface Owner {
  personId: number;
  family: boolean;
  familyId: number | null;
}

// A person as the owner of the own Facts, or null for no person.
function personOwner(personId: number | undefined): Owner | null {
  return personId === undefined
    ? null
    : { personId, family: false, familyId: null };
}

// The owner of a marriage: the family of the couple, through the groom.
function coupleOwner(
  people: InEntry[],
  coupleOf: (a: number, b: number) => number | null
): Owner | null {
  const groom = people.find((p) => p.role === 'HUSB')?.personId;
  const bride = people.find((p) => p.role === 'WIFE')?.personId;
  if (groom === undefined || bride === undefined) return null;
  return { personId: groom, family: true, familyId: coupleOf(groom, bride) };
}

// The owner of the Facts of the Entry, from its people, or null. `coupleOf`
// gives the family where two people are a couple.
export function ownerOf(
  event: EntryEvent | null,
  people: InEntry[],
  coupleOf: (a: number, b: number) => number | null
): Owner | null {
  if (event === 'CHR') {
    return personOwner(people.find((p) => p.role === 'CHIL')?.personId);
  }
  if (event === 'MARR') return coupleOwner(people, coupleOf);
  const [only, ...more] = people;
  return event !== null && more.length === 0
    ? personOwner(only?.personId)
    : null;
}

interface TreeDeps {
  facts: Facts;
  support: ReturnType<typeof createSupport>;
  // The name of the parish of the archive of the Volume, and the years of the
  // Volume. Each is null when it is not known.
  volumeWhere: (
    volumeId: string
  ) => Promise<{ parish: string | null; years: Years | null }>;
}

// The Entry as it would be: the Volume, the Event, the people and the fields.
// `entryId` is set for an edited Entry.
export interface EntryShape {
  volumeId: string;
  entryId?: number;
  event: EntryEvent | null;
  people: InEntry[];
  fields: EntryFields;
}

// The calculated lines of an Entry.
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

  // The Facts that the Citations of the Entry support.
  const supportedBy = db.prepare<{ factId: number }, [number]>(
    `SELECT fc.fact_id AS factId FROM fact_citations fc
     JOIN citations c ON c.id = fc.citation_id WHERE c.entry_id = ?`
  );
  // The Facts of the owner. The Facts that the edited Entry supports have a
  // mark. A couple that is not a family yet has no Facts.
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

  // The fields of a Fact with the values of `now`, as the panel would type
  // them.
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

  // Does one line. The Citation `cited` of the owner then supports the Fact
  // that the line adds, changes or agrees with.
  function doLine(owner: Owner, cited: number, offer: Offer) {
    const factId = factOf(owner, offer);
    if (factId !== null) support.set(cited, factId, true);
  }

  // The changes that the Entry would make to the Facts of its owner.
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
    // The changes that the Entry would make to the tree now.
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
      const cited = cites.citationOf(owner.personId);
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
