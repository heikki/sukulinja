// Tests the state of the Volumes tab: its view, the new requests while a Volume
// downloads, and the actions of its rows.

import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import { cannedAppApi } from '@/client/common/data/dataset-api/app-canned';
import type {
  DownloadState,
  PageMark,
  VolumesRow,
  VolumesView
} from '@/shared/types';

import { downloading, openVolumes, POLL_FIRST_MS, POLL_MS } from './volumes';

function row(id: string, state: DownloadState | null = null): VolumesRow {
  return {
    id,
    label: `I Aa:${id} Pää- ja rippikirjat (1790-1796)`,
    kind: 'rippi',
    years: { from: 1790, to: 1796 },
    digitized: true,
    onDisk: { images: 20, cached: 0, bytes: 0 },
    download: state === null ? null : { volumeId: id, state, error: null },
    offloaded: null,
    archiveId: 'juva',
    archive: 'Juvan seurakunnan arkisto',
    onList: true,
    cited: 1,
    citedAll: 1,
    added: false,
    pages: 'counted',
    steps: { move: 'start', trash: null }
  };
}

function viewOf(...rows: VolumesRow[]): VolumesView {
  return {
    rows,
    listed: true,
    storage: { cap: 100, used: 0, kept: 0, caps: [100] }
  };
}

// A dataset that gives each of `views` in turn. After the last, it gives the
// last again. A 'fail' makes that request fail. A promise answers when it
// settles. The fake keeps each wait of the polling, and a test runs it by hand.
function dataset(views: Array<VolumesView | 'fail' | Promise<VolumesView>>) {
  let asked = 0;
  const waits: Array<{ ms: number; then: () => void }> = [];
  const unlisted: string[] = [];
  const pageWork: string[] = [];
  const api = {
    async volumesView() {
      const next = views[Math.min(asked, views.length - 1)]!;
      asked += 1;
      if (next === 'fail') throw new ApiError('Astia failed.');
      return await next;
    },
    async unlistBook({ volumeId }: { volumeId: string }) {
      unlisted.push(volumeId);
      return await Promise.resolve([]);
    }
  };
  function wait(ms: number, then: () => void) {
    const at = { ms, then };
    waits.push(at);
    return () => {
      waits.splice(waits.indexOf(at), 1);
    };
  }
  const pages = {
    counts: async () => await Promise.resolve({ byHand: 2, pinned: 5 }),
    async mark(book: VolumesRow, as: PageMark | null) {
      pageWork.push(`mark ${book.id} ${as}`);
      await Promise.resolve();
    },
    async survey(book: VolumesRow, model: string) {
      pageWork.push(`survey ${book.id} ${model}`);
      await Promise.resolve();
    },
    async clear(book: VolumesRow) {
      pageWork.push(`clear ${book.id}`);
      await Promise.resolve();
    }
  };
  function open(app = cannedAppApi()) {
    return openVolumes({ api, app, pages, wait });
  }
  return { open, waits, unlisted, pageWork, asked: () => asked };
}

// Runs the next wait, as if its time came.
async function runWait(waits: Array<{ then: () => void }>) {
  waits.shift()?.then();
  await Bun.sleep(0);
}

test('a Volume is downloading while it is downloading or waiting to', () => {
  expect(downloading([row('1'), row('2', 'stopped')])).toBe(false);
  expect(downloading([row('1'), row('2', 'queued')])).toBe(true);
});

test('the open tab asks again while a Volume downloads, soon at first, then less often', async () => {
  const going = viewOf(row('1', 'downloading'));
  const { open, waits, asked } = dataset([
    going,
    going,
    going,
    going,
    going,
    viewOf(row('1'))
  ]);
  const volumes = open();
  await volumes.open();
  const seen: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    seen.push(waits[0]!.ms);
    // eslint-disable-next-line no-await-in-loop -- one wait at a time
    await runWait(waits);
  }
  expect(seen).toEqual([POLL_FIRST_MS, 500, 1000, POLL_MS, POLL_MS]);
  expect(asked()).toBe(6);
  // The download is done, so the requests stop.
  expect(waits).toEqual([]);
  expect(volumes.view.get()).toEqual(viewOf(row('1')));
});

test('a closed tab stops asking, and the view preloaded as the dataset opens never polls', async () => {
  const { open, waits } = dataset([viewOf(row('1', 'downloading'))]);
  const volumes = open();
  await volumes.preload();
  expect(waits).toEqual([]);
  await volumes.open();
  expect(waits).toHaveLength(1);
  volumes.close();
  expect(waits).toEqual([]);
});

test('a preload keeps the view already there, and its failure shows nothing', async () => {
  const failing = dataset(['fail']).open();
  await failing.preload();
  expect(failing.view.get()).toBeNull();
  const first = viewOf(row('1'));
  const later = dataset([first, viewOf(row('2'))]).open();
  await later.load();
  await later.preload();
  expect(later.view.get()).toEqual(first);
});

test('a view that fails keeps the one shown, and is failed when there was none until the tab opens again', async () => {
  const first = dataset(['fail']).open();
  await first.load();
  expect(first.view.get()).toBe('failed');
  const shown = viewOf(row('1'));
  const volumes = dataset([shown, 'fail']).open();
  await volumes.load();
  await volumes.load();
  expect(volumes.view.get()).toEqual(shown);
});

test("only the latest ask's view is shown", async () => {
  const old = viewOf(row('old'));
  const now = viewOf(row('now'));
  const slow = Promise.withResolvers<VolumesView>();
  const volumes = dataset([slow.promise, now]).open();
  const first = volumes.load();
  await volumes.load();
  slow.resolve(old);
  await first;
  expect(volumes.view.get()).toEqual(now);
});

test("a row's action is done, then the view asked for again", async () => {
  const { open, asked, unlisted } = dataset([viewOf(row('1'))]);
  const app = cannedAppApi();
  const volumes = open(app);
  await volumes.startDownload('1');
  await volumes.offload('1');
  await volumes.remove('1');
  await volumes.unlist('1');
  expect(app.calls).toEqual([
    { name: 'startDownload', input: { volumeId: '1' } },
    { name: 'offload', input: { volumeId: '1' } },
    { name: 'removeVolume', input: { volumeId: '1' } }
  ]);
  expect(unlisted).toEqual(['1']);
  expect(asked()).toBe(4);
});

test("the page numbers' menu works through the state, one action at a time", async () => {
  const { open, pageWork } = dataset([viewOf(row('1'))]);
  const volumes = open();
  expect(await volumes.pageCounts(row('1'))).toEqual({ byHand: 2, pinned: 5 });
  await volumes.markPages(row('1'), 'checked');
  await volumes.surveyPages(row('1'), 'claude-haiku-5-5');
  await volumes.clearPages(row('1'));
  expect(pageWork).toEqual([
    'mark 1 checked',
    'survey 1 claude-haiku-5-5',
    'clear 1'
  ]);
});

test('a refused action keeps the last view and says why, until the tab closes', async () => {
  const shown = viewOf(row('1'));
  const app = cannedAppApi({
    offload: async () => {
      await Promise.reject(new ApiError('The offload folder is away.'));
    }
  });
  const volumes = dataset([shown, 'fail']).open(app);
  await volumes.open();
  await volumes.offload('1');
  expect(volumes.refused.get()).toBe('The offload folder is away.');
  expect(volumes.view.get()).toEqual(shown);
  expect(volumes.busy.get()).toBe(false);
  volumes.close();
  expect(volumes.refused.get()).toBeNull();
  // A refusal after the tab closed is not kept for display.
  await volumes.offload('1');
  expect(volumes.refused.get()).toBeNull();
});

test('what offloading frees is asked once for each view', async () => {
  const app = cannedAppApi({
    offloadFrees: async () => await Promise.resolve(42)
  });
  const volumes = dataset([viewOf(row('1'))]).open(app);
  await volumes.load();
  await volumes.askFrees('1');
  await volumes.askFrees('1');
  expect(volumes.frees.get().get('1')).toBe(42);
  await volumes.load();
  await volumes.askFrees('1');
  expect(app.calls.filter((c) => c.name === 'offloadFrees')).toHaveLength(2);
});

test('the This tree / All trees choice stays as it was left when the tab opens again', async () => {
  const volumes = dataset([viewOf()]).open();
  await volumes.open();
  expect(volumes.treeOnly.get()).toBe(true);
  volumes.setTreeOnly(false);
  volumes.close();
  await volumes.open();
  expect(volumes.treeOnly.get()).toBe(false);
});
