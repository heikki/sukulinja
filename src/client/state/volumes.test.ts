// The Volumes tab's state: its view, asked for again while a Volume
// downloads, and what its rows do.

import { expect, test } from 'bun:test';

import { ApiError } from '@/client/dataset-api';
import { cannedAppApi } from '@/client/dataset-api/app-canned';
import type { DownloadState, VolumesRow, VolumesView } from '@/common/types';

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

// A dataset whose view is each of `views` in turn, then the last again;
// 'fail' fails that ask. Each later wait is recorded, to be run by hand.
function dataset(views: Array<VolumesView | 'fail'>) {
  let asked = 0;
  const waits: Array<{ ms: number; then: () => void }> = [];
  const unlisted: string[] = [];
  const api = {
    async volumesView() {
      const next = views[Math.min(asked, views.length - 1)]!;
      asked += 1;
      if (next === 'fail') throw new ApiError('Astia failed.');
      return await Promise.resolve(next);
    },
    async unlistBook(volumeId: string) {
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
  return { api, waits, unlisted, asked: () => asked, wait };
}

// The next wait run, as its time comes.
async function tick(waits: Array<{ then: () => void }>) {
  const next = waits.shift();
  next?.then();
  await Bun.sleep(0);
}

test('busy while any is downloading or waiting to', () => {
  expect(downloading([row('1'), row('2', 'stopped')])).toBe(false);
  expect(downloading([row('1'), row('2', 'queued')])).toBe(true);
});

test('asks again while a Volume downloads and the tab is open, soon at first, then less often', async () => {
  const going = viewOf(row('1', 'downloading'));
  const { api, waits, wait, asked } = dataset([
    going,
    going,
    going,
    going,
    viewOf(row('1'))
  ]);
  const volumes = openVolumes(api, cannedAppApi(), { wait });
  await volumes.open();
  expect(waits.map((w) => w.ms)).toEqual([POLL_FIRST_MS]);
  await tick(waits);
  await tick(waits);
  await tick(waits);
  expect(asked()).toBe(4);
  expect(waits.map((w) => w.ms)).toEqual([POLL_MS]);
  // Done: no more asking.
  await tick(waits);
  expect(waits).toEqual([]);
  expect(volumes.view.get()).toEqual(viewOf(row('1')));
});

test('a closed tab stops asking, and the view asked as the dataset opens never polls', async () => {
  const going = viewOf(row('1', 'downloading'));
  const { api, waits, wait } = dataset([going]);
  const volumes = openVolumes(api, cannedAppApi(), { wait });
  await volumes.load();
  expect(waits).toEqual([]);
  await volumes.open();
  expect(waits).toHaveLength(1);
  volumes.close();
  expect(waits).toEqual([]);
});

test('a view that fails keeps the one shown, and is failed when there was none', async () => {
  const shown = viewOf(row('1'));
  const failing = dataset(['fail']);
  const first = openVolumes(failing.api, cannedAppApi(), failing);
  await first.load();
  expect(first.view.get()).toBe('failed');
  const later = dataset([shown, 'fail']);
  const volumes = openVolumes(later.api, cannedAppApi(), later);
  await volumes.load();
  await volumes.load();
  expect(volumes.view.get()).toEqual(shown);
});

test("a row's action is done, then the view asked for again", async () => {
  const { api, wait, asked, unlisted } = dataset([viewOf(row('1'))]);
  const app = cannedAppApi();
  const volumes = openVolumes(api, app, { wait });
  await volumes.startDownload('1');
  await volumes.offload('1');
  await volumes.remove('1');
  await volumes.unlist('1');
  expect(app.calls).toEqual([
    { name: 'startDownload', args: ['1'] },
    { name: 'offload', args: ['1'] },
    { name: 'removeVolume', args: ['1'] }
  ]);
  expect(unlisted).toEqual(['1']);
  expect(asked()).toBe(4);
});

test('a refused action keeps the last view and says why, until the tab closes', async () => {
  const shown = viewOf(row('1'));
  const { api, wait } = dataset([shown, 'fail']);
  const app = cannedAppApi({
    offload: async () => {
      await Promise.reject(new ApiError('The offload folder is away.'));
    }
  });
  const volumes = openVolumes(api, app, { wait });
  await volumes.open();
  await volumes.offload('1');
  expect(volumes.refused.get()).toBe('The offload folder is away.');
  expect(volumes.view.get()).toEqual(shown);
  expect(volumes.busy.get()).toBe(false);
  volumes.close();
  expect(volumes.refused.get()).toBeNull();
});

test('what offloading frees is asked once for each view', async () => {
  const { api, wait } = dataset([viewOf(row('1'))]);
  const app = cannedAppApi({
    offloadFrees: async () => await Promise.resolve(42)
  });
  const volumes = openVolumes(api, app, { wait });
  await volumes.load();
  await volumes.askFrees('1');
  await volumes.askFrees('1');
  expect(volumes.frees.get().get('1')).toBe(42);
  await volumes.load();
  await volumes.askFrees('1');
  expect(app.calls.filter((c) => c.name === 'offloadFrees')).toHaveLength(2);
});

test('the This tree / All trees choice stays as it was left', () => {
  const { api, wait } = dataset([viewOf()]);
  const volumes = openVolumes(api, cannedAppApi(), { wait });
  expect(volumes.treeOnly.get()).toBe(true);
  volumes.setTreeOnly(false);
  volumes.close();
  expect(volumes.treeOnly.get()).toBe(false);
});
