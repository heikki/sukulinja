// Tests the selection of a person on the chart, without the DOM. A fake
// ChartView records the calls to the chart element, in order.

import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { MemoryOptions } from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import type { ChartView, UrlView } from '@/client/common/state';
import type { PersonDetails, PersonRow } from '@/shared/types';

function row(id: number): PersonRow {
  return {
    id,
    given: `P${id}`,
    surname: null,
    sex: null,
    birth_year: null,
    death_year: null,
    birth_date: null,
    death_date: null,
    died: false,
    photo_path: null,
    crop: null
  };
}

function details(id: number): PersonDetails {
  return {
    id,
    name: null,
    sex: null,
    facts: [],
    marriages: [],
    notes: [],
    citations: [],
    photos: []
  };
}

// Four people: a couple, 1 and 2, and their child 3. Person 4 is in no family.
// An added relative is a new person with a number from 4001, as in the app.
function dataset(options: MemoryOptions = {}) {
  const persons = [1, 2, 3, 4].map(row);
  return memoryDatasetApi(
    {
      persons,
      families: [{ id: 1, husband_id: 1, wife_id: 2, child_ids: [3] }],
      details: { 1: details(1), 2: details(2), 3: details(3), 4: details(4) }
    },
    {
      answers: {
        addRelative: async ({ relative: { who } }) => {
          if ('personId' in who) return who.personId;
          const id = 4001 + persons.length - 4;
          persons.push({ ...row(id), given: who.given });
          return await Promise.resolve(id);
        }
      },
      ...options
    }
  );
}

// The chart element. It draws `drawn` and records its calls.
function fakeView(drawn: number[]) {
  const told: string[] = [];
  const view: ChartView = {
    draws: (id) => drawn.includes(id),
    drawn: () => drawn,
    show: (id, at) => {
      told.push(at === null ? `show ${id}` : `show ${id} at clicked`);
    },
    rerooting: (pin) => {
      const where = pin === null ? 'centre' : `${pin.x},${pin.y}`;
      told.push(`reroot at ${where}`);
    },
    writeUrl: (push) => {
      told.push(push ? 'push' : 'replace');
    },
    redrawn: async () => {
      told.push('redrawn');
      await Promise.resolve();
    }
  };
  return { view, told };
}

function url(rootId: number | null, selectedId: number | null = null) {
  return (): UrlView => ({ rootId, selectedId, panned: false });
}

// The app state with the chart loaded from `from`, which draws `drawn`.
async function loaded(drawn: number[], from = url(1)) {
  const state = openAppState(dataset());
  const { view, told } = fakeView(drawn);
  state.chart.attach(view);
  await state.chart.load(from);
  return {
    state,
    told,
    selectedId: () => state.selected.id.get(),
    root: () => state.chart.root.get()
  };
}

test("starts from the URL's Root and Selected person", async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3], url(1, 3));
  expect(state.tree.people.get().persons.size).toBe(4);
  expect(state.tree.people.get().parentFamByPerson.get(3)?.id).toBe(1);
  expect([root(), selectedId()]).toEqual([1, 3]);
  expect(told).toEqual([]);
});

test("someone the URL names who isn't there gives the default Root, written back", async () => {
  const { told, selectedId, root } = await loaded([1, 2, 3], url(99, 3));
  expect([root(), selectedId()]).toEqual([1, 1]);
  expect(told).toEqual(['replace']);
});

test("a dataset that can't load says why", async () => {
  const state = openAppState(dataset({ down: true }));
  await state.chart.load(url(1));
  expect(state.chart.loading.get()).toBe(false);
  expect(state.chart.error.get()).toBe('The app is not responding.');
  expect(state.chart.root.get()).toBe(null);
});

test('selecting someone drawn shows their card, and keeps Root', async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3]);
  state.chart.select(3, [{ x: 10, y: 20 }]);
  expect([root(), selectedId()]).toEqual([1, 3]);
  expect(told).toEqual(['replace', 'show 3 at clicked']);
});

test('a step selects someone drawn, showing no card and keeping Root', async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3]);
  state.chart.step(3);
  expect([root(), selectedId()]).toEqual([1, 3]);
  expect(told).toEqual(['replace']);
});

test("selecting someone the chart doesn't draw builds it around them", async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3]);
  state.chart.select(4);
  expect([root(), selectedId()]).toEqual([4, 4]);
  expect(told).toEqual(['reroot at centre', 'push']);
});

test('makeRoot pins the new chart where asked; on Root, it only selects', async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3], url(1, 3));
  state.chart.makeRoot(2, { x: 5, y: 6 });
  expect([root(), selectedId()]).toEqual([2, 2]);
  state.chart.makeRoot(2);
  expect(told).toEqual(['reroot at 5,6', 'push', 'replace', 'show 2']);
});

test('Back or Forward follows the URL, writing no URL', async () => {
  const { state, told, selectedId, root } = await loaded([1, 2, 3]);
  state.chart.follow(url(2, 3), () => undefined);
  expect([root(), selectedId()]).toEqual([2, 3]);
  // With its own pan, nothing is pinned.
  state.chart.follow(
    () => ({ rootId: 1, selectedId: null, panned: true }),
    () => undefined
  );
  expect([root(), selectedId()]).toEqual([1, 1]);
  // A person that is not in the dataset cannot be Root.
  state.chart.follow(url(99), () => undefined);
  expect(root()).toBe(1);
  expect(told).toEqual(['reroot at centre']);
});

test('without a chart drawn, selecting makes Root', async () => {
  const state = openAppState(dataset());
  await state.chart.load(url(1));
  state.chart.select(3);
  expect(state.chart.root.get()).toBe(3);
  expect(state.selected.id.get()).toBe(3);
});

test('someone added is selected once the chart is drawn with them', async () => {
  const drawn = [1, 2, 3];
  const { state, told, selectedId, root } = await loaded(drawn);
  function who(given: string) {
    return { given, surname: 'Esimerkki', sex: 'M' } as const;
  }
  // The chart draws the new person when it draws again.
  drawn.push(4001);
  await state.chart.added(
    await state.personEdits.addRelative(3, {
      relation: 'child',
      who: who('Pekka'),
      familyId: null
    })
  );
  expect(state.tree.people.get().persons.get(4001)?.given).toBe('Pekka');
  expect([root(), selectedId()]).toEqual([1, 4001]);
  // The chart centres on a person that it does not draw.
  await state.chart.added(
    await state.personEdits.addRelative(1, {
      relation: 'father',
      who: who('Olli'),
      familyId: null
    })
  );
  expect([root(), selectedId()]).toEqual([4002, 4002]);
  expect(told).toEqual([
    'redrawn',
    'replace',
    'show 4001',
    'redrawn',
    'reroot at centre',
    'push'
  ]);
});
