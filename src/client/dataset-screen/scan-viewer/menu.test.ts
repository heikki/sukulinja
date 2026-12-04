import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import { openSelected } from '@/client/common/state/people/selected';
import { openViewer } from '@/client/common/state/viewer';
import type { CitationRow, Link } from '@/shared/types';

import { linkItems } from './menu';

const BOX = { left: 100, top: 200, width: 500, height: 50 };
const AT_ENTRY: Link = {
  volumeId: '201',
  volume: 'I Aa:201',
  url: '',
  precision: 'entry',
  image: 18,
  box: BOX,
  certainty: 'hand'
};
// An Estimate on the Image, with no Box.
const ON_IMAGE: Link = {
  volumeId: '201',
  volume: 'I Aa:201',
  url: '',
  precision: 'image',
  image: 18,
  certainty: 'estimated'
};

function citation(id: number, entryId: number | null): CitationRow {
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
    citedPage: null,
    cited: null,
    supports: [],
    entryId,
    event: null,
    fields: null,
    role: null
  };
}

// The viewer, open on the Box of the citation. The Volume lists the citation.
async function viewing(c: CitationRow, link = AT_ENTRY) {
  const api = memoryDatasetApi({
    volumes: {
      '201': { images: 40, citations: [{ personId: 1, citation: c, link }] }
    }
  });
  const { viewer } = openAppState(api);
  viewer.open({ citation: c, link });
  await Bun.sleep(0);
  return viewer;
}

// These tests do not check the targets of the items.
function unasked() {
  return undefined;
}
const NONE = {
  chooseVolume: unasked,
  placeBox: unasked,
  editBox: unasked,
  cite: unasked,
  remind: unasked
};

function labels(
  viewer: Awaited<ReturnType<typeof viewing>>,
  where: { onBox: boolean; canBox: boolean }
) {
  return linkItems(viewer, where, NONE).map((i) => i.label);
}

test('an Entry offers Delete on its Box; a Conversion or Match, Discard; a Match, Confirm', async () => {
  const made = await viewing(citation(1, 1));
  expect(labels(made, { onBox: true, canBox: true })).toEqual([
    'Edit',
    'Delete',
    'Add reminder…'
  ]);
  const marked = await viewing(citation(2, null));
  expect(labels(marked, { onBox: true, canBox: true })).toEqual([
    'Edit',
    'Discard',
    'Add reminder…'
  ]);
  const vision = await viewing(citation(3, null), {
    ...AT_ENTRY,
    certainty: 'match'
  });
  expect(labels(vision, { onBox: true, canBox: true })).toEqual([
    'Confirm',
    'Discard',
    'Add reminder…'
  ]);
});

test('New entry shows over the full Image, with nothing pending', async () => {
  const viewer = await viewing(citation(1, null), ON_IMAGE);
  expect(labels(viewer, { onBox: false, canBox: true })).toEqual([
    'Place entry',
    'New entry',
    'Add reminder…',
    'Change Volume…'
  ]);
  expect(labels(viewer, { onBox: false, canBox: false })).toEqual([
    'Add reminder…',
    'Change Volume…'
  ]);
  viewer.change.placeEntry(BOX);
  expect(labels(viewer, { onBox: false, canBox: true })).toEqual([
    'Change Volume…'
  ]);
});

test("Place entry isn't offered with the source's Box on the Image", async () => {
  const viewer = await viewing(citation(1, null));
  expect(labels(viewer, { onBox: false, canBox: true })).toEqual([
    'New entry',
    'Add reminder…',
    'Change Volume…'
  ]);
});

test('Add reminder… waits for the pending Box, and for Astia to list the Image', async () => {
  const viewer = await viewing(citation(1, null));
  viewer.change.placeEntry(BOX);
  expect(labels(viewer, { onBox: true, canBox: true })).toEqual([
    'Discard changes'
  ]);

  const api = memoryDatasetApi({
    volumes: { '201': { images: 40, citations: [] } }
  });
  const listing = openAppState(api).viewer;
  listing.open({ citation: citation(1, null), link: AT_ENTRY });
  expect(labels(listing, { onBox: false, canBox: true })).not.toContain(
    'Add reminder…'
  );
});

test('Place entry names whom the record names and its reference, under the label', async () => {
  const cited = {
    ...citation(1, null),
    record: { name: 'Anna Putkoin', fields: [], household: [] },
    cited: {
      parish: null,
      kind: 'rippi' as const,
      years: { from: 1790, to: 1796 }
    },
    citedPage: 18
  };
  const viewer = await viewing(cited, ON_IMAGE);
  const where = { onBox: false, canBox: true };
  expect(linkItems(viewer, where, NONE)[0]).toMatchObject({
    label: 'Place entry',
    detail: ['Anna Putkoin', 'Pää- ja rippikirjat 1790–1796\u00a0· p.\u00a018']
  });
});

test('Place entry names one made in the app by its Image', async () => {
  const viewer = await viewing(citation(1, 1), ON_IMAGE);
  const where = { onBox: false, canBox: true };
  expect(linkItems(viewer, where, NONE)[0]?.detail).toEqual([
    'I Aa:201, Image 18'
  ]);
});

test('a saved Entry on another Image is moved, by the Selected person and its page', async () => {
  const paged = {
    ...citation(1, 1),
    fields: { date: null, lifeDate: null, place: null, page: 143 }
  };
  const viewer = await viewing(paged);
  viewer.show(19);
  await Bun.sleep(0);
  const where = { onBox: false, canBox: true };
  expect(linkItems(viewer, where, NONE, 'Eva Lisa')[0]).toMatchObject({
    label: 'Move entry',
    detail: ['Eva Lisa', 'I Aa:201\u00a0· p.\u00a0143']
  });
  // With no page, the Entry gives its Image.
  const unpaged = await viewing(citation(2, 1));
  unpaged.show(19);
  await Bun.sleep(0);
  expect(linkItems(unpaged, where, NONE, 'Eva Lisa')[0]?.detail).toEqual([
    'Eva Lisa',
    'I Aa:201\u00a0· Image 18'
  ]);
});

test('Change Volume… is offered whatever the source', async () => {
  const made = await viewing(citation(1, 1));
  expect(labels(made, { onBox: false, canBox: false })).toEqual([
    'Add reminder…',
    'Change Volume…'
  ]);
});

test('opened on an Image with no source, a new Citation and a Reminder are offered', async () => {
  const api = memoryDatasetApi({
    volumes: { '201': { images: 40, citations: [] } }
  });
  const { viewer } = openAppState(api);
  viewer.openImage({ volumeId: '201', volume: 'I Aa:201', image: 18 });
  await Bun.sleep(0);
  expect(labels(viewer, { onBox: false, canBox: true })).toEqual([
    'New entry',
    'Add reminder…',
    'Change Volume…'
  ]);
  expect(labels(viewer, { onBox: false, canBox: false })).toEqual([
    'Add reminder…',
    'Change Volume…'
  ]);
  viewer.change.newEntry(BOX);
  expect(labels(viewer, { onBox: true, canBox: true })).toEqual([
    'Discard changes'
  ]);
});

test('pointing at Place entry says so, for the panel to mark it', async () => {
  const viewer = await viewing(citation(1, null), ON_IMAGE);
  const [place] = linkItems(viewer, { onBox: false, canBox: true }, NONE);
  place?.hover?.(true);
  expect(viewer.placing.get()).toBe(true);
  place?.hover?.(false);
  expect(viewer.placing.get()).toBe(false);
});

test("an Entry's Box offers Edit, and with others in it, Delete entry", async () => {
  const volume = 'I C:1 Syntyneiden ja kastettujen luettelot';
  const link = { ...AT_ENTRY, volume };
  function row(id: number, personId: number) {
    const c = { ...citation(id, id), recordKey: 'entry 7', entryId: 7 };
    return { personId, citation: c, link };
  }
  const api = memoryDatasetApi({
    volumes: { '201': { images: 40, citations: [row(1, 1), row(2, 3)] } }
  });
  const { viewer } = openAppState(api);
  viewer.open({ citation: row(1, 1).citation, link });
  await Bun.sleep(0);
  expect(labels(viewer, { onBox: true, canBox: true })).toEqual([
    'Edit',
    'Delete entry',
    'Add reminder…'
  ]);
  linkItems(viewer, { onBox: true, canBox: true }, NONE)[0]?.run();
  expect(viewer.change.pending.get()).toMatchObject({
    kind: 'edit',
    editing: { entryId: 7 }
  });
});

test('Locating the estimates is offered where there are any on the Image', async () => {
  const api = memoryDatasetApi({
    volumes: {
      '201': {
        images: 40,
        citations: [1, 2].map((id) => ({
          personId: id,
          citation: citation(id, null),
          link: ON_IMAGE
        }))
      }
    }
  });
  const { viewer } = openAppState(api);
  viewer.open({ citation: citation(1, null), link: ON_IMAGE });
  await Bun.sleep(0);
  const find = {
    model: 'Haiku 5.5',
    run: unasked,
    runVolume: unasked
  };
  expect(labels(viewer, { onBox: false, canBox: true })).not.toContain(
    'Locate estimates on this Image'
  );
  const items = linkItems(
    viewer,
    { onBox: false, canBox: true },
    {
      ...NONE,
      locate: find
    }
  );
  expect(
    items.find((i) => i.label === 'Locate estimates on this Image')?.detail
  ).toBe('2 people · Vision Match · Haiku 5.5');
  expect(
    items.find((i) => i.label === 'Locate estimates in this Volume')?.detail
  ).toBe('2 people · page survey first · Haiku 5.5');
});

test("the Volume's page numbers aren't worked on from the Scan viewer's menu", async () => {
  const api = memoryDatasetApi({
    volumes: {
      '201': { images: 40, citations: [], pins: [{ image: 2, pages: [8] }] }
    }
  });
  const viewer = openViewer(api, openSelected(api));
  viewer.openImage({ volumeId: '201', volume: 'I Aa:201', image: 2 });
  await Bun.sleep(0);
  const open = {
    ...NONE,
    locate: { model: 'Haiku 5.5', run: unasked, runVolume: unasked }
  };
  const where = { onBox: false, canBox: false };
  expect(linkItems(viewer, where, open).map((i) => i.label)).toEqual([
    'Add reminder…',
    'Change Volume…'
  ]);
});
