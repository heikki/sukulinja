import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type {
  MemoryDataset,
  MemoryDatasetApi
} from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import { trusted } from '@/shared/trusted';
import type {
  CitationRow,
  Link,
  PersonDetails,
  StalePin
} from '@/shared/types';

const ARCHIVE = { url: '', archive: 'Juvan seurakunnan arkisto' };

function onImage(
  volumeId: string,
  image: number,
  certainty: 'hand' | 'estimated'
): Link {
  return {
    ...ARCHIVE,
    volumeId,
    volume: `I Ab:${volumeId}`,
    precision: 'image',
    image,
    certainty
  };
}

function churchBook(id: number): CitationRow {
  return {
    id,
    source: null,
    reference: null,
    entry: 'p. 463',
    referenceEntry: 'p. 463',
    page: null,
    record: null,
    text: null,
    churchBook: true,
    recordKey: `citation ${id}`,
    citedPage: 463,
    cited: null,
    supports: [],
    entryId: null,
    event: null,
    fields: null,
    role: null
  };
}

const C1 = churchBook(1);
const MARKED = onImage('301', 247, 'hand');
const STALE: StalePin[] = [
  { kind: 'record', by: 'hand', image: 247, record: 5 }
];

function person(): PersonDetails {
  return {
    id: 1,
    name: 'Person 1',
    sex: 'U',
    facts: [],
    marriages: [],
    notes: [],
    citations: [C1],
    photos: []
  };
}

// The reference of person 1, with a Conversion on Image 247 of Volume 301.
// Astia scanned Volume 301 again with 434 Images, but not Volume 302.
function data(): MemoryDataset {
  return {
    details: { 1: person() },
    links: { 1: [{ citationId: 1, links: [MARKED] }] },
    volumes: {
      '301': {
        images: 455,
        citations: [{ personId: 1, citation: C1, link: MARKED }],
        rescan: { images: 434, stale: STALE }
      },
      '302': { images: 10, citations: [] }
    }
  };
}

async function settle() {
  await Bun.sleep(0);
}

async function opened(given = data()) {
  const api = memoryDatasetApi(given);
  const state = openAppState(api);
  state.chart.select(1);
  await settle();
  state.viewer.open({ citation: C1, link: MARKED });
  await settle();
  return { api, data: given, viewer: state.viewer };
}

// The Volumes of the calls with that name, in order.
function asked(api: MemoryDatasetApi, name: keyof DatasetApi) {
  return api.inputsOf(name).map((input) => {
    if (typeof input === 'string') return input;
    return trusted<{ volumeId: string }>(input).volumeId;
  });
}

test('showing a re-scanned Volume asks about it, once while shown', async () => {
  const { api, viewer } = await opened();
  expect(viewer.filming.rescan.get()).toEqual({
    cached: 455,
    images: 434,
    stale: STALE
  });
  await viewer.filming.imageFailed();
  expect(asked(api, 'volumeRescan')).toEqual(['301']);
});

test('an Image failing asks again when showing the Volume got no answer', async () => {
  const given = data();
  const api = memoryDatasetApi(given);
  const state = openAppState(api);
  state.chart.select(1);
  await settle();
  const answer = api.volumeRescan;
  api.volumeRescan = async () =>
    await Promise.reject(new ApiError('Astia is down'));
  state.viewer.open({ citation: C1, link: MARKED });
  await settle();
  expect(state.viewer.filming.rescan.get()).toBeNull();
  api.volumeRescan = answer;
  await state.viewer.filming.imageFailed();
  expect(state.viewer.filming.rescan.get()).not.toBeNull();
});

test("showing a Volume Astia hasn't re-scanned asks nothing more", async () => {
  const given = data();
  delete given.volumes!['301']!.rescan;
  const { viewer } = await opened(given);
  expect(viewer.filming.rescan.get()).toBeNull();
  await viewer.filming.imageFailed();
  expect(viewer.filming.rescan.get()).toBeNull();
});

test('switching takes the new filming, and follows the Link resolved anew', async () => {
  const { api, data: given, viewer } = await opened();
  // The Conversion is on the old filming. After a new resolution, it is an
  // estimate.
  given.links![1] = [
    { citationId: 1, links: [onImage('301', 232, 'estimated')] }
  ];
  await viewer.filming.switchToNew();
  expect(asked(api, 'switchFilming')).toEqual(['301']);
  expect(viewer.filming.rescan.get()).toBeNull();
  expect(viewer.filming.old.get()).toBe(false);
  expect(viewer.count.get()).toBe(434);
  expect(asked(api, 'volumeCitations')).toHaveLength(2);
  expect(viewer.source.get()?.link?.certainty).toBe('estimated');
  expect(viewer.image.get()).toBe(232);
});

test('Not now keeps the filming shown, until the Volume is shown again', async () => {
  const { api, viewer } = await opened();
  viewer.filming.keep();
  expect(viewer.filming.rescan.get()).toBeNull();
  // Its Images that are not on disk still cannot load.
  expect(viewer.filming.old.get()).toBe(true);
  await viewer.filming.imageFailed();
  expect(viewer.filming.rescan.get()).toBeNull();
  expect(asked(api, 'switchFilming')).toEqual([]);
  viewer.changeVolume({ id: '302', label: 'I Ab:302', years: null });
  viewer.changeVolume({ id: '301', label: 'I Ab:301', years: null });
  await settle();
  expect(viewer.filming.rescan.get()).not.toBeNull();
  expect(asked(api, 'volumeRescan')).toEqual(['301', '302', '301']);
});

test('the question comes back when asked, until switched', async () => {
  const { viewer } = await opened();
  const asked = viewer.filming.rescan.get();
  viewer.filming.keep();
  viewer.filming.askAgain();
  expect(viewer.filming.rescan.get()).toEqual(asked);
  await viewer.filming.switchToNew();
  viewer.filming.askAgain();
  expect(viewer.filming.rescan.get()).toBeNull();
});

test('a Volume on its old filming is read-only', async () => {
  const { api, viewer } = await opened();
  viewer.filming.keep();
  viewer.change.setBox({ left: 0, top: 0.5, width: 0.5, height: 0.05 });
  expect(viewer.change.pending.get()).toBeNull();
  await viewer.confirm({ citation: C1, link: MARKED });
  expect(asked(api, 'convert')).toEqual([]);
});
