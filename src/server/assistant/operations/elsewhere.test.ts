import type { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openProposal } from '@/server/assistant/proposal';
import { openTreeView } from '@/server/assistant/tree-view';
import { memoryAstia } from '@/server/books/testing';
import { openCitations } from '@/server/citations';
import { openDb } from '@/server/common/database/db';
import type { Handler } from '@/server/common/operations';
import { openServices } from '@/server/datasets/services';
import { treeOperations } from '@/server/datasets/tree-operations';
import { factOperations } from '@/server/facts/operations';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';

import { operationNamed, writeNamed } from './catalogue';

const SCANS = openCitations(join(tmpdir(), 'assistant-elsewhere'), {
  astia: memoryAstia({}),
  datasets: async () => await Promise.resolve([])
});

// Made-up people. Both datasets have Matti (1801–1860) and Liisa (1805–1870)
// from one export, with the same UIDs.
const COUPLE = [
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 UID u-matti',
  '1 BIRT',
  '2 DATE 1801',
  '1 DEAT',
  '2 DATE 1860',
  '0 @I2@ INDI',
  '1 NAME Liisa /Malli/',
  '1 UID u-liisa',
  '1 BIRT',
  '2 DATE 1805',
  '1 DEAT',
  '2 DATE 1870',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@'
];

// Here: also Kaisa Malli (1781–1840), added by hand.
const HERE = [
  ...COUPLE,
  '0 @I3@ INDI',
  '1 NAME Kaisa /Malli/',
  '1 UID u-kaisa-here',
  '1 BIRT',
  '2 DATE 1781',
  '1 DEAT',
  '2 DATE 1840',
  ''
].join('\n');

// There: Antti (1770–1830), the father of Matti, Kaisa (1780–1840) added by
// hand, and a child Juho (born 1990) who may be living.
const THERE = [
  ...COUPLE,
  '0 @I4@ INDI',
  '1 NAME Antti /Esimerkki/',
  '1 SEX M',
  '1 UID u-antti',
  '1 BIRT',
  '2 DATE 1770',
  '2 PLAC Kylä, Pitäjä, Suomi',
  '1 DEAT',
  '2 DATE 1830',
  '0 @I5@ INDI',
  '1 NAME Kaisa /Malli/',
  '1 UID u-kaisa-there',
  '1 BIRT',
  '2 DATE 1780',
  '1 DEAT',
  '2 DATE 1840',
  '0 @I6@ INDI',
  '1 NAME Juho /Esimerkki/',
  '1 BIRT',
  '2 DATE 1990',
  '0 @F2@ FAM',
  '1 HUSB @I4@',
  '1 CHIL @I1@',
  '0 @F3@ FAM',
  '1 HUSB @I1@',
  '1 CHIL @I6@',
  ''
].join('\n');

function opened(gedcom: string) {
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(gedcom), () => null);
  return db;
}

let here = opened(HERE);
let there = opened(THERE);

beforeEach(() => {
  here = opened(HERE);
  there = opened(THERE);
});

function servicesOf(db: Database) {
  return openServices(db, SCANS.forDataset(db), tmpdir());
}

function view() {
  return openTreeView(servicesOf(here), { personId: null }, 2026, {
    list: async () => await Promise.resolve([{ slug: 'old', name: 'Old' }]),
    open: (slug) => (slug === 'old' ? servicesOf(there) : null)
  });
}

// The id of the person by name in the dataset.
function idOf(db: Database, given: string) {
  return db
    .query<{ id: number }, [string]>(
      'SELECT person_id AS id FROM names WHERE given = ?'
    )
    .get(given)!.id;
}

async function read(name: string, input: unknown) {
  const answer = await operationNamed(name)!.run(view(), input as never);
  return answer as Record<string, unknown>;
}

function labelOf(name: string, input: unknown) {
  return operationNamed(name)!.label(view(), input as never);
}

test('lists the other datasets', async () => {
  expect(await read('other_datasets', {})).toEqual({
    datasets: [{ slug: 'old', name: 'Old' }]
  });
});

test('lists who this tree lacks, with their twins here by UID', async () => {
  const missing = await read('missing_people', { dataset: 'old', offset: 0 });
  expect(missing).toMatchObject({
    missing: 2,
    sameByUid: 2,
    leftOutAsMaybeLiving: 1
  });
  const people = missing.people as Array<Record<string, unknown>>;
  const antti = people.find((p) => p.name === 'Antti Esimerkki')!;
  expect(antti.children).toMatchObject([
    { name: 'Matti Esimerkki', here: { id: idOf(here, 'Matti') } }
  ]);
  expect(antti.likelyHere).toEqual([]);
  // Kaisa has no twin by UID, but a person here has her name and years.
  const kaisa = people.find((p) => p.name === 'Kaisa Malli')!;
  expect(kaisa.likelyHere).toEqual([
    expect.objectContaining({ id: idOf(here, 'Kaisa'), born: 1781 })
  ]);
});

test('reads a person of the other dataset, without sources', async () => {
  const antti = await read('other_person', {
    dataset: 'old',
    id: idOf(there, 'Antti')
  });
  expect(antti.sex).toBe('M');
  expect(antti.facts).toContainEqual(
    expect.objectContaining({ tag: 'BIRT', date: '1770', marriage: false })
  );
  expect(antti).not.toHaveProperty('sources');
  // The label names the person there, not their id.
  expect(
    labelOf('other_person', { dataset: 'old', id: idOf(there, 'Antti') })
  ).toBe('Reading Antti Esimerkki of the other dataset');
  expect(labelOf('other_person', { dataset: 'nope', id: 7 })).toBe(
    'Reading person 7 of the other dataset'
  );
  expect(
    await read('other_person', { dataset: 'old', id: idOf(there, 'Juho') })
  ).toEqual({ error: 'No such person there, or they may be living.' });
  expect(await read('other_person', { dataset: 'nope', id: 1 })).toEqual({
    error: 'No such other dataset.'
  });
});

// The request of add_relative for the fields.
function asks(fields: Record<string, unknown>) {
  return writeNamed('add_relative')!.asks(view(), fields as never);
}

const ANTTI = {
  relation: 'father',
  familyId: null,
  given: 'Antti',
  surname: 'Esimerkki',
  sex: 'M',
  facts: [
    {
      tag: 'BIRT',
      date: '1770',
      place: 'Kylä, Pitäjä, Suomi',
      address: '',
      value: '',
      type: ''
    },
    { tag: 'DEAT', date: '1830', place: '', address: '', value: '', type: '' }
  ]
};

// The operations of the dataset, as the app applies a Proposal with them.
function runHere() {
  const services = servicesOf(here);
  const own = {
    ...treeOperations(services),
    ...factOperations(services.facts)
  };
  return async (name: string, input: unknown) => {
    const handler = own[name as keyof typeof own] as Handler<unknown>;
    return await handler(input as never, new AbortController().signal);
  };
}

test('adds a line of new people, each on the one an item before adds', async () => {
  const matti = idOf(here, 'Matti');
  const proposal = openProposal();
  const first = asks({
    ...ANTTI,
    personId: matti,
    personOfItem: null
  });
  if ('rejected' in first) throw new Error(first.rejected);
  expect(first.label).toBe(
    'Add Antti Esimerkki as the father of Matti Esimerkki and 2 facts'
  );
  expect(proposal.propose(first, 'Vanhasta puusta')).toMatchObject({ id: 1 });
  const grandfather = {
    ...ANTTI,
    given: 'Erkki',
    facts: [],
    personId: null,
    personOfItem: 1
  };
  const second = asks(grandfather);
  if ('rejected' in second) throw new Error(second.rejected);
  expect(proposal.propose(second, 'Vanhasta puusta')).toMatchObject({ id: 2 });
  // The second item cannot go before the first.
  expect(await proposal.apply([2], runHere())).toEqual([
    {
      id: 2,
      refused: "Item #1 must be applied first: its person isn't added yet."
    }
  ]);
  expect(await proposal.apply([1, 2], runHere())).toEqual([
    { id: 1, refused: null },
    { id: 2, refused: null }
  ]);
  const services = servicesOf(here);
  const antti = idOf(here, 'Antti');
  const details = services.personDetails(antti)!;
  expect(details.facts.map((f) => f.tag).sort()).toEqual(['BIRT', 'DEAT']);
  const families = services.tree.families();
  function childrenOf(id: number) {
    return families.find((f) => f.husband_id === id)?.child_ids;
  }
  expect(childrenOf(antti)).toEqual([matti]);
  expect(childrenOf(idOf(here, 'Erkki'))).toEqual([antti]);
});

test('refuses an anchor of both kinds, or an item that adds no one', () => {
  expect(asks({ ...ANTTI, personId: 1, personOfItem: 1 })).toEqual({
    rejected: 'Give personId or personOfItem, not both.'
  });
  const twoBirths = {
    ...ANTTI,
    personId: idOf(here, 'Matti'),
    personOfItem: null,
    facts: [ANTTI.facts[0], ANTTI.facts[0]]
  };
  expect(asks(twoBirths)).toEqual({
    rejected: 'Only one BIRT can be added.'
  });
  const proposal = openProposal();
  const onItem = asks({
    ...ANTTI,
    personId: null,
    personOfItem: 3
  });
  if ('rejected' in onItem) throw new Error(onItem.rejected);
  expect(proposal.propose(onItem, '')).toEqual({
    rejected: 'No item #3 in the Proposal.'
  });
});
