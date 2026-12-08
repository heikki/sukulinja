import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { MemoryOptions } from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import type {
  CitationLinks,
  CitationRow,
  Link,
  PersonDetails,
  VolumeCitation
} from '@/shared/types';

import { clampImage } from './places';

const ARCHIVE = { url: '', archive: 'Juvan seurakunnan arkisto' };
const BOX = { left: 0, top: 0.5, width: 1, height: 0.05 };

function onImage(volumeId: string, image: number): Link {
  return {
    ...ARCHIVE,
    volumeId,
    volume: `I Aa:${volumeId}`,
    precision: 'image',
    image,
    certainty: 'estimated'
  };
}

function inVolume(volumeId: string): Link {
  return {
    ...ARCHIVE,
    volumeId,
    volume: `I Aa:${volumeId}`,
    precision: 'volume',
    certainty: 'estimated'
  };
}

function churchBook(id: number, citedPage: number | null): CitationRow {
  return {
    id,
    source: null,
    reference: null,
    entry: null,
    referenceEntry: null,
    page: null,
    record: null,
    text: null,
    churchBook: true,
    recordKey: `citation ${id}`,
    citedPage,
    cited: null,
    supports: [],
    entryId: null,
    event: null,
    fields: null,
    role: null
  };
}

const UNKNOWN = { sex: 'U', facts: [], marriages: [], photos: [], notes: [] };

function person(id: number, citations: CitationRow[]): PersonDetails {
  return { id, name: `Person ${id}`, ...UNKNOWN, citations };
}

// The references of Matti: 11 on Image 18 of Volume 201, 12 at an unknown place
// in it, 13 on Image 5 of Volume 202, and 14 with no link.
const C11 = churchBook(11, 10);
const C12 = churchBook(12, 20);
const C13 = churchBook(13, 5);
const C14 = churchBook(14, null);
const L11 = onImage('201', 18);
const L12 = inVolume('201');
const L13 = onImage('202', 5);
// Puts the entry of the source at BOX on Image `image` of Volume 201, as a
// pending change.

function placing(image: number) {
  return {
    kind: 'place' as const,
    volumeId: '201',
    volume: 'I Aa:201',
    image,
    box: BOX
  };
}
// Reference 21 of Maria, a Match next to reference 11 of Matti.
const C21 = churchBook(21, null);
const VISION_21: Link = {
  ...ARCHIVE,
  volumeId: '201',
  volume: 'I Aa:201',
  precision: 'entry',
  image: 18,
  box: BOX,
  certainty: 'match'
};
const MARKED_21: Link = { ...VISION_21, certainty: 'hand' };

// Reference 12 of Matti, marked as only in Volume 202.
const MARKED_202: Link = {
  ...inVolume('202'),
  volume: 'I Aa:202 (1797-1803)',
  certainty: 'hand'
};
const CHOICE_202 = { id: '202', label: 'I Aa:202 (1797-1803)', years: null };
const CHOICE_201 = { id: '201', label: 'I Aa:201', years: null };
// Reference 15 of person 3, Split between Volumes 201 and 202.
const C15 = churchBook(15, null);
const L15 = inVolume('201');

// Citation 41 of person 4, made in the app at the entry on Image 30 of Volume
// 201.
const C41 = { ...churchBook(41, null), entryId: 41 };
const MADE_41: Link = { ...VISION_21, image: 30, certainty: 'hand' };

const S11 = { citation: C11, link: L11 };
const S12 = { citation: C12, link: L12 };
const S13 = { citation: C13, link: L13 };

const ROW_11: VolumeCitation = {
  personId: 1,
  citation: C11,
  link: L11
};
const ROW_21: VolumeCitation = {
  personId: 2,
  citation: C21,
  link: VISION_21
};

function linksOf(id: number, link: Link): CitationLinks {
  return { citationId: id, links: [link] };
}

function dataset(options: MemoryOptions = {}) {
  return memoryDatasetApi(
    {
      details: {
        1: person(1, [C11, C12, C13, C14]),
        2: person(2, [C21]),
        3: person(3, [C15]),
        4: person(4, [C41])
      },
      links: {
        1: [
          linksOf(11, L11),
          linksOf(12, L12),
          linksOf(13, L13),
          { citationId: 14, unlinked: 'not-digitized' }
        ],
        2: [linksOf(21, VISION_21)],
        3: [{ citationId: 15, links: [L15, inVolume('202')] }],
        4: [linksOf(41, MADE_41)]
      },
      volumes: {
        '201': { images: 40, citations: [ROW_11, ROW_21] },
        '202': { images: 10, citations: [] }
      },
      conversions: {
        12: linksOf(12, MARKED_202),
        15: linksOf(15, { ...L15, certainty: 'hand' }),
        21: linksOf(21, MARKED_21)
      },
      discards: { 21: linksOf(21, onImage('201', 20)) }
    },
    options
  );
}

// Gives every answer that the memory API has.
async function settle() {
  await Bun.sleep(0);
}

// The app state over `api`, with `id` selected and their Links loaded.
async function selecting(id: number, api = dataset()) {
  const state = openAppState(api);
  state.chart.select(id);
  await settle();
  return { api, state, viewer: state.viewer };
}

test("open goes to the Link's Image; one to only the Volume holds anywhere in it", async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  expect(viewer.volume.get()).toEqual({ id: '201', label: 'I Aa:201' });
  expect(viewer.image.get()).toBe(18);
  await settle();
  viewer.show(25);
  viewer.open(S12);
  expect(viewer.image.get()).toBe(25);
  expect(viewer.away.get()).toBe(false);
  viewer.open(S13);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['202', 5]);
  // In another Volume, the viewer opens on the first Image.
  viewer.open(S12);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['201', 1]);
});

test('a Citation made in the app opens on its Image, with its Box', async () => {
  const { state, viewer } = await selecting(4);
  const source = state.selected.sources.get()[0]!.sources[0]!;
  expect(source.status?.label).toBeNull();
  viewer.open({ citation: source.citation, link: source.status!.link! });
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['201', 30]);
  expect(viewer.change.boxHere.get()).toEqual(BOX);
  expect(viewer.change.boxPending.get()).toBe(false);
});

test('opening the source shown goes back to its Image', async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  const first = viewer.source.get();
  await settle();
  viewer.show(20);
  expect(viewer.away.get()).toBe(true);
  viewer.open(S11);
  expect(viewer.image.get()).toBe(18);
  expect(viewer.away.get()).toBe(false);
  expect(viewer.source.get()).not.toBe(first);
});

test('show keeps to the Images Astia lists, once it has said how many', async () => {
  const { api, viewer } = await selecting(1);
  viewer.open(S11);
  viewer.show(99);
  expect(viewer.count.get()).toBe(null);
  expect(viewer.image.get()).toBe(99);
  await settle();
  expect(viewer.count.get()).toBe(40);
  expect(viewer.image.get()).toBe(40);
  viewer.show(41);
  expect(viewer.image.get()).toBe(40);
  viewer.show(0);
  expect(viewer.image.get()).toBe(1);
  expect(api.calls.map((c) => c.name)).toEqual([
    'person',
    'personLinks',
    'volume',
    'volumeCitations',
    'volumePages',
    'volumeRescan'
  ]);
});

test("names the Volume's archive, however it was opened", async () => {
  const api = memoryDatasetApi({
    volumes: {
      '201': { images: 3, citations: [], archive: 'Juvan seurakunnan arkisto' }
    }
  });
  const viewer = openAppState(api).viewer;
  viewer.openImage({ volumeId: '201', volume: 'I Aa:201', image: 2 });
  expect(viewer.archive.get()).toBeNull();
  await Bun.sleep(0);
  expect(viewer.archive.get()).toBe('Juvan seurakunnan arkisto');
});

test('keeps an image number inside the Volume', () => {
  expect(clampImage(0, 354)).toBe(1);
  expect(clampImage(355, 354)).toBe(354);
  expect(clampImage(107.4, 354)).toBe(107);
  expect(clampImage(9999, null)).toBe(9999);
  expect(clampImage(-3, null)).toBe(1);
});

test('step walks the linked sources in order, only while they can be seen', async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  viewer.step(1);
  expect(viewer.source.get()?.citation.id).toBe(11);
  viewer.setSourcesInView(true);
  viewer.step(-1);
  expect(viewer.source.get()?.citation.id).toBe(11);
  const walked = [];
  for (let i = 0; i < 3; i++) {
    viewer.step(1);
    walked.push(viewer.source.get()?.citation.id);
  }
  expect(walked).toEqual([12, 13, 13]);
  viewer.step(-1);
  expect(viewer.source.get()?.citation.id).toBe(12);
});

test('an Image opens with no source, the people beside it as usual', async () => {
  const { state, viewer } = await selecting(1);
  viewer.openImage({ volumeId: '201', volume: 'I Aa:201', image: 18 });
  await settle();
  expect(viewer.opened.get()).toMatchObject({ volumeId: '201', image: 18 });
  expect(viewer.source.get()).toBe(null);
  expect(viewer.volume.get()?.id).toBe('201');
  expect(viewer.image.get()).toBe(18);
  expect(viewer.citations.get()).toEqual([ROW_11, ROW_21]);
  expect(viewer.away.get()).toBe(false);
  expect(viewer.change.boxHere.get()).toBe(null);

  state.chart.select(2);
  expect(viewer.opened.get()).toBe(null);
});

test('selecting someone else closes the viewer', async () => {
  const { state, viewer } = await selecting(1);
  viewer.open(S11);
  state.chart.select(2);
  expect(viewer.source.get()).toBe(null);
  expect(viewer.away.get()).toBe(false);
});

test('picking someone in the viewer selects them, and goes on with their citation', async () => {
  const { state, viewer } = await selecting(1);
  viewer.open(S11);
  state.chart.pick(ROW_21);
  expect(state.selected.id.get()).toBe(2);
  expect(viewer.source.get()).toEqual({ citation: C21, link: VISION_21 });
  // The own row of the Selected person opens immediately, back on its Image.
  viewer.show(30);
  const shown = viewer.source.get();
  expect(viewer.pick(ROW_21)).toBe(null);
  expect(viewer.source.get()).not.toBe(shown);
  expect(viewer.image.get()).toBe(18);
});

test('a pick for one person is dropped when another is selected', async () => {
  const { state, viewer } = await selecting(1);
  viewer.open(S11);
  viewer.pick(ROW_21);
  state.chart.select(3);
  expect(viewer.source.get()).toBe(null);
  state.chart.select(2);
  expect(viewer.source.get()).toBe(null);
});

test('with Astia down the count stays unknown and the citations failed', async () => {
  const state = openAppState(dataset({ down: true }));
  state.viewer.open(S11);
  await settle();
  expect(state.viewer.count.get()).toBe(null);
  expect(state.viewer.citations.get()).toBe('failed');
  expect(state.viewer.image.get()).toBe(18);
});

// ---------------------------------------------------------------- changes

test('changing the Volume only shows it, and its own Volume goes back to the Link', async () => {
  const { api, viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.changeVolume(CHOICE_202);
  expect(viewer.change.pending.get()).toBe(null);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['202', 1]);
  expect(viewer.source.get()).toEqual(S11);
  expect(viewer.away.get()).toBe(true);
  viewer.changeVolume(CHOICE_201);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['201', 18]);
  expect(api.inputsOf('convert')).toEqual([]);
});

test('a source with no Link opens on no Volume, and Cancel stays where the Box was', async () => {
  const { api, viewer } = await selecting(1);
  const unlinked = { unlinked: 'no-volume' as const, archive: ARCHIVE.archive };
  viewer.open({ citation: C14, link: null, unlinked });
  expect(viewer.source.get()?.link).toBe(null);
  expect(viewer.volume.get()).toBe(null);
  expect(viewer.away.get()).toBe(false);
  viewer.changeVolume(CHOICE_202);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['202', 1]);
  await settle();
  viewer.show(7);
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()).toMatchObject({
    volumeId: '202',
    image: 7
  });
  viewer.change.cancel();
  expect(viewer.change.pending.get()).toBe(null);
  expect([viewer.volume.get()?.id, viewer.image.get()]).toEqual(['202', 7]);
  expect(api.inputsOf('convert')).toEqual([]);
});

test('placing a Box puts the source there, pending, and Cancel goes back to the Link', async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()).toMatchObject(placing(18));
  expect(viewer.change.boxPending.get()).toBe(true);
  viewer.change.cancel();
  expect(viewer.change.pending.get()).toBe(null);
  expect(viewer.change.boxHere.get()).toBe(null);
});

test('moving off the Volume of a pending Box waits on it', async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.change.placeEntry(BOX);
  viewer.changeVolume(CHOICE_202);
  expect(viewer.leaving.get()).toBe(true);
  expect(viewer.volume.get()?.id).toBe('201');
  // No Image shows while the question is open.
  viewer.show(19);
  expect(viewer.image.get()).toBe(18);
  viewer.answer('keep');
  viewer.changeVolume(CHOICE_202);
  expect(viewer.leaving.get()).toBe(true);
  viewer.answer('discard');
  expect(viewer.change.pending.get()).toBe(null);
  expect(viewer.volume.get()?.id).toBe('202');
  // With nothing pending, the shown Image does not need an answer to leave.
  viewer.show(3);
  expect(viewer.leaving.get()).toBe(false);
  expect(viewer.image.get()).toBe(3);
});

test('a way out waits on the pending change: kept or discarded', async () => {
  const { viewer } = await selecting(2);
  const vision = { citation: C21, link: VISION_21 };
  viewer.open(vision);
  await settle();
  viewer.change.placeEntry(viewer.change.boxHere.get()!);
  viewer.close();
  expect(viewer.leaving.get()).toBe(true);
  expect(viewer.source.get()?.citation.id).toBe(21);

  viewer.answer('keep');
  expect(viewer.leaving.get()).toBe(false);
  expect(viewer.change.pending.get()).not.toBe(null);

  viewer.close();
  viewer.answer('discard');
  expect(viewer.source.get()).toBe(null);
});

test('leaving runs at once with nothing pending, and keeping on editing runs `stay`', async () => {
  const { viewer } = await selecting(1);
  const ran: string[] = [];
  viewer.open(S11);
  await settle();
  viewer.leave(() => {
    ran.push('go');
  });
  viewer.change.placeEntry(BOX);
  viewer.leave(
    () => {
      ran.push('go');
    },
    () => {
      ran.push('stay');
    }
  );
  expect(ran).toEqual(['go']);
  viewer.answer('keep');
  expect(ran).toEqual(['go', 'stay']);
});

test('selecting someone else waits on the pending change, then closes', async () => {
  const { state, viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.change.placeEntry(BOX);
  state.chart.select(2);
  expect(viewer.leaving.get()).toBe(true);
  viewer.answer('keep');
  expect(state.selected.id.get()).toBe(1);
  state.chart.select(2);
  viewer.answer('discard');
  expect(state.selected.id.get()).toBe(2);
  expect([viewer.source.get(), viewer.change.pending.get()]).toEqual([
    null,
    null
  ]);
  expect(viewer.leaving.get()).toBe(false);
});

test("editing a Match's Box starts from it, and Save sends the Box", async () => {
  const { api, viewer } = await selecting(2);
  viewer.open({ citation: C21, link: VISION_21 });
  await settle();
  expect(viewer.change.boxHere.get()).toEqual(BOX);
  expect(viewer.change.boxPending.get()).toBe(false);
  viewer.change.placeEntry(viewer.change.boxHere.get()!);
  expect(viewer.change.pending.get()).toMatchObject(placing(18));
  expect(viewer.change.boxPending.get()).toBe(true);
  const moved = { ...BOX, top: 0.6 };
  viewer.change.setBox(moved);
  expect(viewer.change.boxHere.get()).toEqual(moved);
  await viewer.change.save();
  expect(api.inputsOf('convert')).toMatchObject([
    { citationId: 21, at: { volumeId: '201', image: 18 } }
  ]);
});

test('a Discard waits to be saved, and takes the Box back where it is', async () => {
  const { api, viewer } = await selecting(2);
  viewer.open({ citation: C21, link: VISION_21 });
  await settle();
  viewer.change.discard();
  expect(viewer.change.discarding.get()).toBe(true);
  viewer.change.cancel();
  expect(viewer.change.discarding.get()).toBe(false);
  expect(viewer.source.get()?.link).toEqual(VISION_21);
  viewer.change.discard();
  await viewer.change.confirmDiscard();
  await settle();
  expect(api.calls.slice(-5).map((c) => c.name)).toEqual([
    'discard',
    'person',
    'volumeCitations',
    'volumePages',
    'personLinks'
  ]);
  expect(api.inputsOf('discard')).toMatchObject([
    { citationId: 21, at: { volumeId: '201', image: 18 } }
  ]);
  expect(viewer.change.discarding.get()).toBe(false);
  expect(viewer.source.get()?.link).toEqual(onImage('201', 20));
  // The viewer stays at the old location of the Box.
  expect(viewer.image.get()).toBe(18);
});

test('a Discard needs a Box, and moving off its Image drops it', async () => {
  const { state, viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.change.discard();
  expect(viewer.change.discarding.get()).toBe(false);
  state.chart.select(2);
  await settle();
  viewer.open({ citation: C21, link: VISION_21 });
  await settle();
  viewer.change.discard();
  viewer.show(19);
  expect(viewer.leaving.get()).toBe(false);
  expect(viewer.change.discarding.get()).toBe(false);
  viewer.show(18);
  viewer.change.discard();
  // An edit of the Box also drops it.
  viewer.change.placeEntry(viewer.change.boxHere.get()!);
  expect(viewer.change.discarding.get()).toBe(false);
  expect(viewer.change.boxPending.get()).toBe(true);
});

test('a Box drawn on another Image moves the source there', async () => {
  const { viewer } = await selecting(1);
  viewer.open(S11);
  await settle();
  viewer.show(22);
  viewer.change.placeEntry(BOX);
  expect(viewer.change.pending.get()).toMatchObject(placing(22));
});
