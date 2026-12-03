// Tests the placement of the entry of a Church-book reference in the Scan
// viewer. Its Entry pane is the same pane as for Edit (ADR-0026, ADR-0033). A
// save changes the reference into an Entry for all people that cite the record
// (ADR-0016), with the data of the pane, in one request. The tests use the
// server of the app.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { askedTally } from '@/client/common/data/dataset-api/contract-coverage';
import { NO_TYPED, openAppState } from '@/client/common/state';
import { recordTyped } from '@/client/common/state/entry/lines';
import {
  baptismCitation,
  juvaAstia,
  VOLUMES
} from '@/server/citations/testing';
import { NO_FIELDS } from '@/shared/entries/events';
import { plainRecord } from '@/shared/record-text';
import type { InEntry } from '@/shared/types';

// The Juva baptisms, under an id in the Astia form.
const VOLUME = '203';
const BOX = { left: 100, top: 200, width: 500, height: 50 };

// Made-up people: a child (1) and their mother (2). Both cite the baptism of
// the child as MyHeritage gave it. A man (3) is in no family.
const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Juho /Esimerkki/',
  '1 CHR',
  '2 DATE 3 MAR 1795',
  '0 @I2@ INDI',
  '1 NAME Maria /Esimerkki/',
  '1 SEX F',
  '0 @I3@ INDI',
  '1 NAME Pekka /Esimerkki/',
  '1 SEX M',
  '0 @F1@ FAM',
  '1 WIFE @I2@',
  '1 CHIL @I1@',
  ''
].join('\n');

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let api: DatasetApi | null = null;

beforeEach(async () => {
  served = await servedDataset(
    GEDCOM,
    juvaAstia(undefined, { [VOLUME]: VOLUMES['juva-3'] }),
    {
      // The baptism of the child, which both cite.
      seed({ db }) {
        const { page, text } = baptismCitation(9001, '3. Maalis 1795', 'Juho');
        for (const person of [1, 2]) {
          db.run(
            `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
             VALUES ('person', ?, ?, ?, 0)`,
            [person, page, text]
          );
        }
      }
    }
  );
  ({ api } = served);
});

// The calls to the served datasets of this file, over all its tests.
const tally = askedTally();

afterEach(async () => {
  tally.add(served);
  await served?.close();
});

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i += 1) {
    // eslint-disable-next-line no-await-in-loop -- until the state settles
    await Bun.sleep(5);
  }
}

// The child is selected and open on their reference, which links the Volume.
async function viewing() {
  const state = openAppState(api!);
  await state.chart.load(() => ({ rootId: 1, selectedId: 1, panned: false }));
  await until(() => state.selected.details.get() !== null);
  const citation = state.selected.details.get()!.citations[0]!;
  const links = await linksOf(citation.id);
  state.viewer.open({ citation, link: links[0]! });
  await until(() => Array.isArray(state.viewer.citations.get()));
  return { state, viewer: state.viewer, citation };
}

async function linksOf(citationId: number) {
  for await (const found of api!.personLinks({ personId: 1 })) {
    if (found.citationId === citationId && 'links' in found) {
      return found.links;
    }
  }
  return [];
}

// The people of the citations of the Volume, by Entry, Role and Event.
async function citingNow() {
  const rows = await api!.volumeCitations({ volumeId: VOLUME });
  return rows.map((r) => ({
    personId: r.personId,
    entryId: r.citation.entryId,
    role: r.citation.role,
    event: r.citation.event,
    date: r.citation.fields?.date ?? null,
    box: 'box' in r.link ? r.link.box : null
  }));
}

async function refused(saving: Promise<unknown>, words: string) {
  const err: unknown = await saving.then(() => null).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect((err as ApiError).message).toContain(words);
}

const BOTH = [
  { personId: 1, role: 'CHIL' },
  { personId: 2, role: 'MOTH' }
];

test("Place entry's pane names the record's people and tells its kind, as Edit's does", async () => {
  const { viewer, citation } = await viewing();
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'place',
    image: 1,
    box: BOX,
    // A baptism in a Volume of baptisms. It names the child and its mother as
    // in the tree, with the date of its record. The page of the Image is only
    // counted, so the pane does not offer it.
    cite: {
      event: 'CHR',
      people: BOTH,
      fields: { ...NO_TYPED, date: '3.3.1795', page: '' }
    },
    named: [1, 2]
  });
  expect(await viewer.change.save()).toBeNull();

  const entryId = (await citingNow())[0]?.entryId ?? null;
  expect(entryId).not.toBeNull();
  const after = {
    entryId,
    event: 'CHR' as const,
    date: '3 MAR 1795',
    box: BOX
  };
  expect(await citingNow()).toEqual([
    { personId: 1, role: 'CHIL', ...after },
    { personId: 2, role: 'MOTH', ...after }
  ]);
  expect(viewer.change.pending.get()).toBeNull();
  expect(viewer.source.get()).toMatchObject({
    citation: { id: citation.id, entryId },
    link: { precision: 'entry', box: BOX }
  });
});

test('an Entry pane left as it starts saves only the Conversion', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  await viewer.change.save();
  const rows = await citingNow();
  expect(rows.map((r) => [r.personId, r.box])).toEqual([
    [1, BOX],
    [2, BOX]
  ]);
  expect(rows[0]?.entryId).not.toBeNull();
  expect(rows[0]?.entryId).toBe(rows[1]?.entryId ?? null);
  expect(viewer.change.pending.get()).toBeNull();
});

test("the record's transcription starts the Entry pane's text, and the text as changed is the Entry's", async () => {
  const { viewer, citation } = await viewing();
  const text = plainRecord(citation.record!)!;
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()?.cite.text).toBe(text);
  viewer.change.form.setText(`${text}\nChecked against the scan`);
  await viewer.change.save();
  const rows = await api!.volumeCitations({ volumeId: VOLUME });
  expect(rows.map((r) => r.citation.text)).toEqual([
    `${text}\nChecked against the scan`,
    `${text}\nChecked against the scan`
  ]);
});

test('one taken out of the Entry pane goes from the Entry the Conversion made', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.change.form.drop(2);
  await viewer.change.save();
  expect(await citingNow()).toMatchObject([
    { personId: 1, role: 'CHIL', box: BOX }
  ]);
});

test('an Entry pane that would be refused is refused before the Conversion', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.change.form.setField('date', 'sometime');
  await refused(viewer.change.save(), 'write the date as');
  viewer.change.form.setField('date', '');
  viewer.change.form.drop(1);
  viewer.change.form.drop(2);
  await refused(viewer.change.save(), 'Name someone in it.');
  expect((await citingNow()).map((r) => r.box)).toEqual([null, null]);
  expect(viewer.change.pending.get()).toMatchObject({ kind: 'place' });
});

test("the record's dates start the Entry pane, and the tree's Fact that agrees takes it as its source", async () => {
  const { state, viewer, citation } = await viewing();
  const fields = recordTyped('CHR', citation.record);
  expect(fields).toEqual({
    date: '3.3.1795',
    lifeDate: '',
    place: '',
    page: ''
  });
  // A page set by hand on the Image is sure, so the pane starts from it.
  await viewer.pages.setHere([1]);
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()?.cite.fields).toEqual({
    ...fields,
    page: '1'
  });
  await viewer.change.save();
  expect((await citingNow())[0]).toMatchObject({ date: '3 MAR 1795' });
  await until(
    () => (state.selected.details.get()?.citations[0]?.supports.length ?? 0) > 0
  );
  const details = state.selected.details.get()!;
  const christening = details.facts.find((f) => f.tag === 'CHR');
  expect(details.citations[0]?.supports).toEqual([christening!.id]);
  expect(details.facts.filter((f) => f.tag === 'CHR')).toHaveLength(1);
});

test("Edit of an Entry with no dates starts from its Transcription's, as Place entry does", async () => {
  const { state, viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.change.form.setField('date', '');
  await viewer.change.save();
  await until(() => viewer.entry.kind.get() === 'entry');
  viewer.change.editEntry();
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'edit',
    cite: { fields: { date: '3.3.1795', lifeDate: '' } }
  });
  await viewer.change.save();
  await until(
    () => (state.selected.details.get()?.citations[0]?.supports.length ?? 0) > 0
  );
  const details = state.selected.details.get()!;
  const christening = details.facts.find((f) => f.tag === 'CHR');
  expect(details.citations[0]?.supports).toEqual([christening!.id]);
});

test("an edited Entry's lines know the Fact it supports from another of its kind", async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  await viewer.change.save();
  const entryId = (await citingNow())[0]!.entryId!;
  // A second Christening, which a person made by hand after that.
  served!.db().run(
    `INSERT INTO facts (scope_type, scope_id, tag, date_text, sort_order)
     VALUES ('person', 1, 'CHR', '1796', 9)`
  );
  const asked = {
    volumeId: VOLUME,
    event: 'CHR' as const,
    people: BOTH,
    fields: { date: '3 MAR 1795', lifeDate: null, place: null, page: null }
  };
  // After a new request, the pane offers the agreeing Fact. After an edit, the
  // pane keeps it.
  expect((await api!.entryOffers(asked)).offers).toMatchObject([
    { tag: 'CHR', action: 'support' }
  ]);
  expect((await api!.entryOffers({ ...asked, entryId })).offers).toMatchObject([
    { tag: 'CHR', action: 'support', kept: true }
  ]);
});

test('another kind of entry chosen keeps whom it names, in the Roles it has', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.change.form.setEvent('RESI');
  expect(viewer.change.pending.get()?.cite).toMatchObject({
    event: 'RESI',
    people: [
      { personId: 1, role: null },
      { personId: 2, role: null }
    ]
  });
  // A person that is alone in a baptism is its child, with their parents.
  viewer.change.form.drop(2);
  viewer.change.form.setEvent('CHR');
  expect(viewer.change.pending.get()?.cite.people).toEqual(BOTH);
});

test('a pane that the server refuses saves no Conversion (ADR-0026)', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  // Only the server knows that a Groom is not in a baptism.
  viewer.change.form.setPeople([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'HUSB' }
  ]);
  await refused(viewer.change.save(), "isn't a Role in this kind of entry");
  expect((await citingNow()).map((r) => r.box)).toEqual([null, null]);
  expect(viewer.change.pending.get()).toMatchObject({ kind: 'place' });
});

test("another kind of entry than its Book's saves as one Entry of that kind", async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.change.form.setEvent('RESI');
  await viewer.change.save();
  const rows = await citingNow();
  expect(rows).toMatchObject([
    { personId: 1, role: null, event: 'RESI', box: BOX },
    { personId: 2, role: null, event: 'RESI', box: BOX }
  ]);
  expect(rows[0]?.entryId).toBe(rows[1]?.entryId ?? null);
  expect(viewer.change.pending.get()).toBeNull();
});

test("the pane's form tells its boxes, its unread fields and what it needs", async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  const { form } = viewer.change;
  expect(form.missing.get()).toBeNull();
  await until(() => form.lines.get().length > 0);
  const [line] = form.lines.get();
  expect(line).toMatchObject({
    offer: { tag: 'CHR', action: 'support' },
    ticked: true
  });
  form.setTick((line as { key: string }).key, false);
  expect(form.lines.get()[0]).toMatchObject({ ticked: false });
  form.setField('date', 'sometime');
  form.setField('page', '12a');
  expect([...form.unread.get()]).toEqual(['date', 'page']);
  form.drop(1);
  form.drop(2);
  expect(form.missing.get()).toBe('Name someone in it.');
  // The child brings their mother from the tree.
  form.name(1, 'CHIL');
  expect(viewer.change.pending.get()?.cite.people).toEqual(BOTH);
});

// An Entry of the baptisms on Image 1, made in the app, at the Box.
async function entryAtBox(people: InEntry[]) {
  await api!.citeEntry({
    at: {
      volumeId: VOLUME,
      image: 1,
      fileId: `${VOLUME}-f1`,
      box: BOX,
      event: 'CHR',
      text: null,
      fields: NO_FIELDS,
      ticked: []
    },
    people
  });
}

test('a pane is checked with the people of the Entry that the record joins, before the Conversion', async () => {
  await entryAtBox([{ personId: 3, role: 'CHIL' }]);
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  // The Entry at the Box is about another child.
  await refused(viewer.change.save(), 'stay as saved');
  expect((await citingNow()).map((r) => [r.personId, r.box])).toEqual([
    [1, null],
    [2, null],
    [3, BOX]
  ]);
  expect(viewer.change.pending.get()).toMatchObject({ kind: 'place' });
});

test('the Entry that the record joins keeps its people', async () => {
  await entryAtBox([{ personId: 3, role: null }]);
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  await viewer.change.save();
  const rows = await citingNow();
  expect(rows.map((r) => [r.personId, r.role])).toEqual([
    [1, 'CHIL'],
    [2, 'MOTH'],
    [3, null]
  ]);
  expect(new Set(rows.map((r) => r.entryId)).size).toBe(1);
});

test("a family's citation of the record gets no Role of a person", async () => {
  const { page, text } = baptismCitation(9001, '3. Maalis 1795', 'Juho');
  served!.db().run(
    `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
       VALUES ('family', 1, ?, ?, 0)`,
    [page, text]
  );
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  await viewer.change.save();
  expect(
    served!
      .db()
      .query("SELECT role FROM citations WHERE scope_type = 'family'")
      .all()
  ).toEqual([{ role: null }]);
  expect((await citingNow()).map((r) => r.role)).toEqual(['CHIL', 'MOTH']);
});

test('a marriage placed for a couple that is not a family makes them one, as a new Entry does', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  const { form } = viewer.change;
  form.setEvent('MARR');
  form.setPeople([
    { personId: 3, role: 'HUSB' },
    { personId: 2, role: 'WIFE' }
  ]);
  await until(() => form.lines.get().length > 0);
  expect(form.lines.get()[0]).toMatchObject({
    offer: { tag: 'MARR', action: 'add' },
    ticked: true
  });
  await viewer.change.save();
  const db = served!.db();
  const family = db
    .query<{ id: number }, []>(
      'SELECT id FROM families WHERE husband_id = 3 AND wife_id = 2'
    )
    .get();
  expect(family).not.toBeNull();
  expect(
    db
      .query(
        "SELECT tag, date_text AS date FROM facts WHERE scope_type = 'family' AND scope_id = ?"
      )
      .all(family!.id)
  ).toEqual([{ tag: 'MARR', date: '3 MAR 1795' }]);
  expect((await citingNow()).map((r) => [r.personId, r.role])).toEqual([
    [2, 'WIFE'],
    [3, 'HUSB']
  ]);
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('place-entry')).toEqual([]);
});
