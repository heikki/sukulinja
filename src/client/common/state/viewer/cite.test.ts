// Tests the citation of an entry from the Scan viewer, with a source or with
// none. A pending Box for a new Citation of a person is saved and opened, or
// cancelled. A Citation from the app is deleted. The tests use the server of
// the app, so they check the Entries of the dataset after the action.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { openAppState } from '@/client/common/state';
import { juvaAstia, rippiCitation, VOLUMES } from '@/server/books/testing';
import { NO_FIELDS } from '@/shared/entries/events';
import type { CitationRow, Link } from '@/shared/types';

// The first Juva rippikirja, under an id in the Astia form.
const VOLUME = '201';
const VOLUME_LABEL = VOLUMES['juva-1'];
const BOX = { left: 100, top: 200, width: 500, height: 50 };

// Made-up people: Matti (1), with a rippikirja reference that has an Estimate
// on Image 12, and Juho (2).
const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '0 @I2@ INDI',
  '1 NAME Juho /Esimerkki/',
  ''
].join('\n');

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let api: DatasetApi | null = null;

beforeEach(async () => {
  served = await servedDataset(
    GEDCOM,
    juvaAstia(undefined, { [VOLUME]: VOLUME_LABEL }),
    {
      seed({ db }) {
        const { page, text } = rippiCitation(5001, '1790 - 1796', 12);
        db.run(
          `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
           VALUES ('person', 1, ?, ?, 0)`,
          [page, text]
        );
      }
    }
  );
  ({ api } = served);
});

afterEach(async () => {
  await served?.close();
});

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i += 1) {
    // eslint-disable-next-line no-await-in-loop -- until the state settles
    await Bun.sleep(5);
  }
}

// The Citations from the app in the Volume, by person, location and text.
async function madeNow() {
  const rows = await api!.volumeCitations({ volumeId: VOLUME }).catch(() => []);
  return rows
    .filter((r) => r.citation.entryId !== null)
    .map((r) => ({
      personId: r.personId,
      text: r.citation.text,
      image: 'image' in r.link ? r.link.image : null,
      box: 'box' in r.link ? r.link.box : null
    }));
}

// Matti is selected, and his reference is open on Image 12.
async function viewing() {
  const state = openAppState(api!);
  await state.chart.load(() => ({ rootId: 1, selectedId: 1, panned: false }));
  await until(() => state.selected.details.get() !== null);
  const [reference] = (await api!.person({ personId: 1 })).citations;
  const link: Link = (await api!.volumeCitations({ volumeId: VOLUME }))[0]!
    .link;
  const source = { citation: reference!, link };
  state.viewer.open(source);
  await until(() => Array.isArray(state.viewer.citations.get()));
  return { state, viewer: state.viewer, reference: reference! };
}

test('a pending Citation is saved for its person, with its text, and opens', async () => {
  const { state, viewer } = await viewing();
  viewer.change.newEntry(BOX);
  // An entry of a rippikirja that names no one. The reference of the Selected
  // person already links the Image.
  expect(viewer.change.pending.get()?.cite).toMatchObject({
    event: 'RESI',
    people: []
  });
  viewer.change.form.setPeople([{ personId: 2, role: null }]);
  expect(viewer.change.boxHere.get()).toEqual(BOX);
  expect(viewer.change.boxPending.get()).toBe(true);
  const moved = { ...BOX, top: 260 };
  viewer.change.setBox(moved);
  viewer.change.form.setText('  Baptism 12.3.1795 ');
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'new',
    cite: {
      people: [{ personId: 2, role: null }],
      text: '  Baptism 12.3.1795 '
    }
  });

  await state.chart.save();
  expect(await madeNow()).toEqual([
    { personId: 2, text: 'Baptism 12.3.1795', image: 12, box: moved }
  ]);
  expect(viewer.change.pending.get()).toBeNull();
  // The Citation is for Juho, who is selected, and the viewer shows it.
  expect(state.selected.id.get()).toBe(2);
  expect(viewer.source.get()?.citation.entryId).not.toBeNull();
  expect(viewer.image.get()).toBe(12);
});

test("a pending entry's Role goes to whoever is named in it, and someone taken out leaves it", async () => {
  const { viewer } = await viewing();
  viewer.change.newEntry(BOX);
  viewer.change.form.setPeople([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'FATH' }
  ]);
  viewer.change.form.setInEntry({ personId: 3, role: 'FATH' });
  viewer.change.form.drop(1);
  expect(viewer.change.pending.get()).toMatchObject({
    cite: { people: [{ personId: 3, role: 'FATH' }] }
  });
  viewer.change.form.drop(3);
  const refused = await viewer.change.save().catch((err: unknown) => err);
  expect(refused).toMatchObject({ message: 'Name someone in it.' });
  expect(await madeNow()).toEqual([]);
});

test('a pending Citation without text is saved with none, and Cancel leaves nothing', async () => {
  const { viewer, reference } = await viewing();
  viewer.change.newEntry(BOX);
  viewer.change.cancel();
  expect(viewer.change.pending.get()).toBeNull();
  expect(viewer.source.get()?.citation.id).toBe(reference.id);

  viewer.show(14);
  await until(() => viewer.image.get() === 14);
  viewer.change.newEntry(BOX);
  expect(await viewer.change.save()).toBeNull();
  expect(await madeNow()).toEqual([
    { personId: 1, text: null, image: 14, box: BOX }
  ]);
  // The own Citation of Matti. The viewer opens on it, and Matti stays
  // selected.
  expect(viewer.source.get()?.citation).toMatchObject({
    text: null
  });
});

test('a pending Box moves to another Image of the Volume, and saves there from a third', async () => {
  const { viewer } = await viewing();
  viewer.openImage({ volumeId: VOLUME, volume: VOLUME_LABEL, image: 16 });
  await until(() => viewer.image.get() === 16);
  viewer.change.newEntry(BOX);
  viewer.show(17);
  expect(viewer.change.boxAway.get()).toBe(16);
  // With no source, Move here moves the Box as it does for a source. The Box
  // keeps its place.
  viewer.change.moveHere();
  expect(viewer.change.pending.get()).toMatchObject({ image: 17, box: BOX });
  viewer.change.setBox({ ...BOX, top: 300 });
  viewer.show(18);
  expect(viewer.change.boxAway.get()).toBe(17);
  await viewer.change.save();
  expect(await madeNow()).toEqual([
    { personId: 1, text: null, image: 17, box: { ...BOX, top: 300 } }
  ]);
});

test('the pending Box of a source stays on its Image during a show, and moves with Move here', async () => {
  const { viewer } = await viewing();
  viewer.change.placeEntry(BOX);
  viewer.show(14);
  expect(viewer.leaving.get()).toBe(false);
  expect(viewer.image.get()).toBe(14);
  expect(viewer.change.pending.get()).toMatchObject({ image: 12 });
  expect(viewer.change.boxHere.get()).toBeNull();
  // Back shows the Box on its own Image.
  viewer.change.toBox();
  expect(viewer.image.get()).toBe(12);
  expect(viewer.change.boxHere.get()).toEqual(BOX);
  viewer.show(14);
  viewer.change.moveHere();
  expect(viewer.change.pending.get()).toMatchObject({ image: 14, box: BOX });
  expect(viewer.change.boxAway.get()).toBeNull();
});

test('opened on an Image with no source, a new Citation is made and opens', async () => {
  const { viewer } = await viewing();
  viewer.openImage({ volumeId: VOLUME, volume: VOLUME_LABEL, image: 16 });
  await until(() => viewer.image.get() === 16);
  viewer.change.newEntry(BOX);
  viewer.change.setBox({ ...BOX, top: 300 });
  expect(viewer.change.pending.get()).toMatchObject({
    image: 16,
    box: { top: 300 },
    cite: { people: [{ personId: 1 }] }
  });
  viewer.change.form.setText('Baptism 1.2.1800');
  await viewer.change.save();
  expect(viewer.source.get()?.citation.text).toBe('Baptism 1.2.1800');
  expect(viewer.source.get()?.link).toMatchObject({ image: 16 });
  expect(viewer.change.pending.get()).toBeNull();
});

test('opened on an Image with no source, Cancel drops the pending Citation', async () => {
  const { viewer } = await viewing();
  viewer.openImage({ volumeId: VOLUME, volume: VOLUME_LABEL, image: 16 });
  await until(() => viewer.image.get() === 16);
  viewer.change.newEntry(BOX);
  viewer.change.cancel();
  expect(viewer.change.pending.get()).toBeNull();
  expect(viewer.image.get()).toBe(16);
  expect(viewer.source.get()).toBeNull();
});

test('a Discard of a Citation made in the app deletes it, once confirmed', async () => {
  const [made] = await api!.citeEntry({
    at: {
      volumeId: VOLUME,
      image: 20,
      fileId: `${VOLUME}-f20`,
      box: BOX,
      event: 'RESI',
      text: null,
      fields: NO_FIELDS,
      ticked: []
    },
    people: [{ personId: 1, role: null }]
  });
  const { viewer } = await viewing();
  const citation: CitationRow = made!.citation;
  viewer.open({ citation, link: made!.link });
  await until(() => viewer.image.get() === 20);
  viewer.change.discard();
  expect(viewer.change.discarding.get()).toBe(true);
  viewer.change.cancel();
  expect(await madeNow()).toHaveLength(1);

  viewer.change.discard();
  await viewer.change.confirmDiscard();
  expect(await madeNow()).toEqual([]);
  expect(viewer.source.get()).toBeNull();
});
