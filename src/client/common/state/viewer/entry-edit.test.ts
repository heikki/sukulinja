// Tests the edit of an Entry from its Box in the Scan viewer (ADR-0026). The
// Entry pane changes its people, its fields and its Box in one save. The tests
// also delete the whole Entry. The tests use the server of the app, so they
// check the Entry after the action.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { askedTally } from '@/client/common/data/dataset-api/contract-coverage';
import { openAppState } from '@/client/common/state';
import { baptismCitation, juvaAstia, VOLUMES } from '@/server/books/testing';
import { NO_FIELDS } from '@/shared/entries/events';
import type { VolumeCitation } from '@/shared/types';

// The Juva baptisms, under an id in the Astia form.
const VOLUME = '203';
const BOX = { left: 100, top: 200, width: 500, height: 50 };

// Made-up people: a child (1), their mother (2), another woman (3) and a
// man (4).
const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Juho /Esimerkki/',
  '0 @I2@ INDI',
  '1 NAME Maria /Esimerkki/',
  '0 @I3@ INDI',
  '1 NAME Liisa /Malli/',
  '0 @I4@ INDI',
  '1 NAME Matti /Malli/',
  ''
].join('\n');

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let api: DatasetApi | null = null;

beforeEach(async () => {
  served = await servedDataset(
    GEDCOM,
    juvaAstia(undefined, { [VOLUME]: VOLUMES['juva-3'] }),
    {
      // The own baptism of the mother, as MyHeritage gave it.
      seed({ db }) {
        const { page, text } = baptismCitation(9001, '3. Maalis 1765', 'Maria');
        db.run(
          `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
           VALUES ('person', 2, ?, ?, 0)`,
          [page, text]
        );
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

// The Citations of the Entry, as the citations of the Volume list them now.
async function entryNow(entryId: number) {
  const rows = await api!.volumeCitations({ volumeId: VOLUME });
  return rows
    .filter((r) => r.citation.entryId === entryId)
    .map((r) => ({
      personId: r.personId,
      role: r.citation.role,
      text: r.citation.text,
      image: 'image' in r.link ? r.link.image : null,
      box: 'box' in r.link ? r.link.box : null
    }));
}

// The child is selected and open on their Citation of an Entry on Image 12. The
// Entry also names their mother.
async function viewing() {
  const made = await api!.citeEntry({
    at: {
      volumeId: VOLUME,
      image: 12,
      fileId: `${VOLUME}-f12`,
      box: BOX,
      event: 'CHR',
      text: 'Kaste 1.2.1790',
      fields: NO_FIELDS,
      ticked: []
    },
    people: [
      { personId: 1, role: 'CHIL' },
      { personId: 2, role: 'MOTH' }
    ]
  });
  const child = made[0]!;
  const state = openAppState(api!);
  state.chart.select(1);
  await until(() => state.selected.details.get() !== null);
  state.viewer.open({ citation: child.citation, link: child.link });
  await until(() => Array.isArray(state.viewer.citations.get()));
  return { viewer: state.viewer, child, entryId: child.citation.entryId! };
}

test('editing starts from the Entry as it is, and Cancel leaves it so', async () => {
  const { viewer, child, entryId } = await viewing();
  viewer.change.editEntry();
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'edit',
    cite: {
      people: [
        { personId: 1, role: 'CHIL' },
        { personId: 2, role: 'MOTH' }
      ],
      text: 'Kaste 1.2.1790'
    },
    editing: { entryId }
  });
  expect(viewer.change.boxPending.get()).toBe(true);
  viewer.change.cancel();
  expect(viewer.change.pending.get()).toBeNull();
  expect(viewer.source.get()?.citation.id).toBe(child.citation.id);
  expect(await entryNow(entryId)).toMatchObject([
    { personId: 1, text: 'Kaste 1.2.1790', box: BOX },
    { personId: 2, text: 'Kaste 1.2.1790', box: BOX }
  ]);
});

test('one Save adds, takes out, says and moves, and stays on the source', async () => {
  const { viewer, child, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.setInEntry({ personId: 3, role: 'MOTH' });
  viewer.change.form.setInEntry({ personId: 4, role: 'FATH' });
  viewer.change.form.setText('Kaste 2.2.1790');
  const moved = { ...BOX, top: 260 };
  viewer.change.setBox(moved);
  expect(await viewer.change.save()).toBeNull();

  const after = { text: 'Kaste 2.2.1790', image: 12, box: moved };
  expect(await entryNow(entryId)).toEqual([
    { personId: 1, role: 'CHIL', ...after },
    { personId: 3, role: 'MOTH', ...after },
    { personId: 4, role: 'FATH', ...after }
  ]);
  expect(viewer.change.pending.get()).toBeNull();
  expect(viewer.source.get()).toMatchObject({
    citation: { id: child.citation.id },
    link: { box: moved }
  });
  await until(() => viewer.entry.people.get().length === 3);
  expect(viewer.entry.people.get().map((r) => r.personId)).toEqual([1, 3, 4]);
});

test("a Role changed keeps the person's Citation, and the viewer on it", async () => {
  const { viewer, child, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.setPeople([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'FATH' }
  ]);
  expect(viewer.change.form.anew.get()).toBe(false);
  await viewer.change.save();
  const rows: VolumeCitation[] = await api!.volumeCitations({
    volumeId: VOLUME
  });
  expect(
    rows
      .filter((r) => r.citation.entryId === entryId)
      .map((r) => [r.citation.id, r.citation.role])
  ).toEqual([
    [child.citation.id, 'CHIL'],
    [child.citation.id + 1, 'FATH']
  ]);
  expect(viewer.source.get()?.citation.id).toBe(child.citation.id);
});

test('another child saves a new Entry in place of it, the viewer on the Image (ADR-0037)', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.unlock('owner');
  viewer.change.form.setInEntry({ personId: 3, role: 'CHIL' });
  expect(viewer.change.form.anew.get()).toBe(true);
  await viewer.change.save();
  expect(await entryNow(entryId)).toEqual([]);
  const rows = await api!.volumeCitations({ volumeId: VOLUME });
  expect(
    rows
      .filter((r) => r.citation.entryId !== null)
      .map((r) => [r.personId, r.citation.role, r.citation.text])
  ).toEqual([
    [2, 'MOTH', 'Kaste 1.2.1790'],
    [3, 'CHIL', 'Kaste 1.2.1790']
  ]);
  expect(viewer.source.get()).toBeNull();
  expect(viewer.opened.get()).toEqual({
    volumeId: VOLUME,
    volume: VOLUMES['juva-3'],
    image: 12
  });
});

test('an edit refused changes nothing', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.drop(1);
  viewer.change.form.drop(2);
  expect(await viewer.change.save().catch((err: unknown) => err)).toMatchObject(
    {
      message: 'Name someone in it.'
    }
  );
  // A person with a Citation of another entry on the Image.
  await api!.citeEntry({
    at: {
      volumeId: VOLUME,
      image: 12,
      fileId: `${VOLUME}-f12`,
      box: { ...BOX, top: 400 },
      event: 'CHR',
      text: null,
      fields: NO_FIELDS,
      ticked: []
    },
    people: [{ personId: 4, role: 'CHIL' }]
  });
  viewer.change.cancel();
  viewer.change.editEntry();
  viewer.change.form.setText('Kaste 2.2.1790');
  viewer.change.form.setInEntry({ personId: 4, role: 'FATH' });
  expect(await viewer.change.save().catch((err: unknown) => err)).toMatchObject(
    {
      message: 'Their Citations already link this Image.'
    }
  );
  expect(await entryNow(entryId)).toMatchObject([
    { personId: 1, text: 'Kaste 1.2.1790' },
    { personId: 2, text: 'Kaste 1.2.1790' }
  ]);
});

test('deleting the Box of an Entry with others in it deletes the Entry', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.discard();
  await viewer.change.confirmDiscard();
  // Now no one cites the Volume.
  expect(
    served!
      .db()
      .query('SELECT id FROM citations WHERE entry_id = ?')
      .all(entryId)
  ).toEqual([]);
  expect(viewer.source.get()).toBeNull();
});

test("whom the edited Entry can't name: those named, and those with another Citation linking its Image", async () => {
  const { viewer, child } = await viewing();
  // The own baptism of the mother is also marked on the Image, at another Box,
  // as a confirm of a Match does.
  const [own] = (await api!.person({ personId: 2 })).citations;
  const { link } = child;
  if (link.precision !== 'entry') throw new Error('The Entry has a Box.');
  const below = { ...BOX, top: BOX.top + 2 * BOX.height };
  await viewer.confirm({ citation: own!, link: { ...link, box: below } });
  await until(() => {
    const rows = viewer.citations.get();
    return Array.isArray(rows) && rows.some((r) => r.citation.id === own!.id);
  });
  viewer.change.editEntry();
  expect(
    [...viewer.change.form.notNamable.get()].sort((a, b) => a - b)
  ).toEqual([1, 2]);
  // After her removal, the app still refuses her for her other Citation. It
  // does not refuse another removed person.
  viewer.change.form.setInEntry({ personId: 3, role: 'FATH' });
  viewer.change.form.drop(2);
  viewer.change.form.drop(3);
  expect(
    [...viewer.change.form.notNamable.get()].sort((a, b) => a - b)
  ).toEqual([1, 2]);
});

test('someone named with no Role in a baptism can still be given one', async () => {
  const { viewer } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.setInEntry({ personId: 3, role: null });
  expect(viewer.change.form.notNamable.get().has(3)).toBe(false);
  viewer.change.form.setInEntry({ personId: 3, role: 'FATH' });
  expect(viewer.change.form.notNamable.get().has(3)).toBe(true);
});

test('a source retyped in Sources is edited from what it says now', async () => {
  const { viewer, child } = await viewing();
  await viewer.retext(child.citation.id, 'Kaste 2.2.1790');
  expect(viewer.source.get()?.citation.text).toBe('Kaste 2.2.1790');
  viewer.change.editEntry();
  expect(viewer.change.pending.get()).toMatchObject({
    cite: { text: 'Kaste 2.2.1790' }
  });
});

test('a Citation of the Entry deleted in Sources goes from beside the scan', async () => {
  const { viewer, entryId } = await viewing();
  const mother = await entryNow(entryId);
  expect(mother.map((r) => r.personId)).toEqual([1, 2]);
  const rows = viewer.citations.get() as VolumeCitation[];
  const theirs = rows.find((r) => r.personId === 2)!;
  await viewer.uncite(theirs.citation.id);
  expect(
    (viewer.citations.get() as VolumeCitation[]).map((r) => r.personId)
  ).toEqual([1]);
  expect(viewer.source.get()).not.toBeNull();
});

test('moving the Box keeps the lines listed while they are asked again', async () => {
  const { viewer } = await viewing();
  viewer.change.editEntry();
  const form = viewer.change.form;
  form.setField('lifeDate', '30.1.1790');
  await until(() => form.offers.get().length > 0);
  const listed = form.offers.get();
  viewer.change.setBox({ ...BOX, top: 260 });
  expect(form.offers.get()).toBe(listed);
});

// The Entry gets the typed page 143. Then its edit starts again, and the viewer
// shows Image 14.
async function onOtherImage() {
  const at = await viewing();
  at.viewer.change.editEntry();
  at.viewer.change.form.setField('page', '143');
  await at.viewer.change.save();
  at.viewer.change.editEntry();
  at.viewer.show(14);
  await until(() => at.viewer.image.get() === 14);
  return at;
}

test('an Entry moved to another Image takes the page of that Image, over a typed page', async () => {
  const { viewer, entryId } = await onOtherImage();
  await viewer.pages.setHere([80]);
  viewer.change.moveHere();
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'edit',
    image: 14,
    editing: { entryId, image: 12 },
    cite: { fields: { page: '80' } }
  });
  // After the save, the viewer stays on the Citation, at its new Image.
  await viewer.change.save();
  expect(viewer.source.get()?.link).toMatchObject({ image: 14, box: BOX });
  expect(viewer.image.get()).toBe(14);
});

test('an edit goes along to another Image, and Move here moves the Entry there', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.show(14);
  await until(() => viewer.image.get() === 14);
  viewer.change.moveHere();
  expect(viewer.change.pending.get()).toMatchObject({
    image: 14,
    editing: { entryId, image: 12 }
  });
  await viewer.change.save();
  expect(viewer.source.get()?.link).toMatchObject({ image: 14, box: BOX });
});

test('an Entry moved to an Image with no sure page gets an empty page', async () => {
  const { viewer } = await onOtherImage();
  viewer.change.moveHere();
  expect(viewer.change.pending.get()?.cite.fields.page).toBe('');
  // Back on its saved Image, the Entry gets its saved page again.
  viewer.show(12);
  viewer.change.moveHere();
  expect(viewer.change.pending.get()?.cite.fields.page).toBe('143');
  viewer.show(14);
  viewer.change.moveHere();
  // A Box moved on the same Image keeps the typed page.
  viewer.change.form.setField('page', '81');
  viewer.change.setBox({ ...BOX, top: 260 });
  expect(viewer.change.pending.get()?.cite.fields.page).toBe('81');
});

test("the Entry pane lists what the Entry's dates would do, and Save does those ticked", async () => {
  const { viewer, child, entryId } = await viewing();
  viewer.change.editEntry();
  const form = viewer.change.form;
  form.setField('lifeDate', '30.1.1790');
  form.setField('date', '1.2.1790');
  form.setField('place', 'Esimerkkilä 2');
  await until(() => form.offers.get().length === 2);
  expect(form.offers.get()).toMatchObject([
    { tag: 'BIRT', action: 'add', now: { date: '30 JAN 1790' } },
    { tag: 'CHR', action: 'add', now: { date: '1 FEB 1790' } }
  ]);
  form.setTick('CHR add', false);
  await viewer.change.save();

  const details = await api!.person({ personId: 1 });
  const facts = details.facts.map((f) => [f.tag, f.date]);
  expect(facts).toEqual([['BIRT', '30 JAN 1790']]);
  const cited = details.citations.find((c) => c.id === child.citation.id);
  expect(cited?.supports).toEqual([details.facts[0]!.id]);
  expect(cited?.fields).toEqual({
    date: '1 FEB 1790',
    lifeDate: '30 JAN 1790',
    place: 'Esimerkkilä 2',
    // The page of the Image is only counted, so the pane did not offer it.
    page: null
  });

  // The pane opens again. Now the Birth agrees, and the Christening still needs
  // an add.
  viewer.change.editEntry();
  expect(viewer.change.pending.get()).toMatchObject({
    cite: { fields: { lifeDate: '30.1.1790', date: '1.2.1790' } },
    editing: { entryId }
  });
  await until(() => form.offers.get()[0]?.action === 'support');
  expect(form.offers.get().map((o) => [o.tag, o.action])).toEqual([
    ['BIRT', 'support'],
    ['CHR', 'add']
  ]);
});

test("a date the Entry pane can't read is refused on Save, saying how to write it", async () => {
  const { viewer } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.setField('lifeDate', 'maaliskuussa');
  await expect(viewer.change.save()).rejects.toThrow(
    /^Born: write the date as 3\.3\.1761/
  );
});

test('someone new named in the Entry pane is made with the Entry, and only then', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.editEntry();
  const form = viewer.change.form;
  const id = form.nameNew({ given: 'Antti', surname: 'Malli', sex: 'U' });
  form.setInEntry({ personId: id, role: 'FATH' });
  // A person that is named and then removed again is left out.
  form.nameNew({ given: 'Ei', surname: 'Ketään', sex: 'U' });
  expect((await api!.persons()).length).toBe(4);
  await viewer.change.save();

  const persons = await api!.persons();
  const father = persons.find((p) => p.given === 'Antti');
  expect(persons.length).toBe(5);
  expect(father?.sex).toBe('M');
  expect(await entryNow(entryId)).toMatchObject([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'MOTH' },
    { personId: father!.id, role: 'FATH' }
  ]);
  const families = await api!.families();
  expect(families).toMatchObject([{ husband_id: father!.id, child_ids: [1] }]);
});

test('a save after the tree changed under its lines is refused, those shown being what is saved (ADR-0037)', async () => {
  const { viewer, entryId } = await viewing();
  viewer.change.editEntry();
  viewer.change.form.setField('lifeDate', '1.2.1790');
  await until(() => viewer.change.form.offers.get().length > 0);
  // During this time, the tree changes: a person types the own baptism of the
  // mother again.
  const own = (await api!.person({ personId: 2 })).citations.find(
    (c) => c.entryId === null
  );
  await api!.retext({ citationId: own!.id, text: 'Maria, kastettu' });
  expect(await viewer.change.save().catch((err: unknown) => err)).toMatchObject(
    {
      message: 'The tree has changed since; look at the list again.'
    }
  );
  expect(await entryNow(entryId)).toMatchObject([
    { personId: 1, text: 'Kaste 1.2.1790' },
    { personId: 2, text: 'Kaste 1.2.1790' }
  ]);
  // After a new list, the next save follows it.
  await viewer.change.save();
  expect(viewer.change.pending.get()).toBeNull();
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('entry-edit')).toEqual([]);
});
