// The chart of a dataset: its people and their families, its centre person
// (Root), and the selection of a person on it (ADR-0011). A selection waits for
// a pending change in the Scan viewer, then selects. When the chart does not
// draw the person, the person becomes Root. The chart element, as its
// ChartView, gets the moves and the URL writes.

import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import type { Point } from '@/client/pan-zoom';
import type {
  FamilyRow,
  PersonRow,
  PhotoRow,
  VolumeCitation
} from '@/common/types';

import type { PhotosFrom, PhotoViewer } from './photo-viewer';
import type { Readable, Selected } from './selected';
import type { Viewer } from './viewer';

// The people of the dataset, with the parent Family and spouse Families of
// each.
export interface People {
  persons: Map<number, PersonRow>;
  // Every family, as the server lists them.
  families: readonly FamilyRow[];
  parentFamByPerson: Map<number, FamilyRow>;
  spouseFamsByPerson: Map<number, FamilyRow[]>;
}

// Root and the Selected person from the URL. `panned` is true when the URL also
// gives the pan of the chart.
export interface UrlView {
  rootId: number | null;
  selectedId: number | null;
  panned: boolean;
}

// The actions of the chart element when the chart moves.
export interface ChartView {
  // True when the chart draws the person now.
  draws: (id: number) => boolean;
  // All people that it draws now, each one time.
  drawn: () => number[];
  // Shows the whole card of the person, clear of the dock. It uses `at`, the
  // clicked card, else the card that needs the shortest move.
  show: (id: number, at: Point[] | null) => void;
  // The chart will centre on another person next. The new Root is pinned at
  // `pin` on screen, or at the centre of the canvas for null.
  rerooting: (pin: Point | null) => void;
  // Writes Root and the Selected person into the URL. A new Root pushes a
  // history entry. Any other change replaces the entry (ADR-0011).
  writeUrl: (push: boolean) => void;
  // Settles after the chart draws the current people.
  redrawn: () => Promise<void>;
}

// With no chart, no one is drawn and nothing moves.
const UNDRAWN: ChartView = {
  draws: () => false,
  drawn: () => [],
  show: () => undefined,
  rerooting: () => undefined,
  writeUrl: () => undefined,
  redrawn: async () => {
    await Promise.resolve();
  }
};

// The start person of the chart when the URL names no person of the dataset.
const DEFAULT_ROOT_ID = 1;

export interface Chart {
  // Empty until the people load.
  people: Readable<People>;
  loading: Readable<boolean>;
  // The reason for a failed load of the people, in the words of the app.
  error: Readable<string | null>;
  root: Readable<number | null>;
  // Attaches the chart element. The returned detach forgets it.
  attach: (view: ChartView) => () => void;
  // All people that the chart draws now, each one time. It is empty while there
  // is no chart.
  drawn: () => number[];
  // Loads the people, then starts from Root and the Selected person in the URL.
  // `read` gives them after the load.
  load: (read: () => UrlView) => Promise<void>;
  // Reads the people again and keeps their families, as after a Tag changes a
  // portrait. When the read fails, the old people stay.
  reloadPeople: () => Promise<void>;
  // Runs after a change of the families of a person, or after an add of a
  // person. It reads the people and their families again and keeps the
  // selection.
  relinked: () => Promise<void>;
  // Selects a new person after the chart draws them, as for a clicked card.
  // When the chart does not draw them, the chart centres on them.
  added: (id: number) => Promise<void>;
  // Runs after a delete of a person. When the person was Root or the Selected
  // person, `next` replaces them. Then the state reads the people and their
  // families again.
  removed: (id: number, next: number) => Promise<void>;
  // The only way to select a person (ADR-0012), for the details of the dock.
  // After a save or discard of a pending change in the Scan viewer, the chart
  // shows their card. When the chart does not draw them, it centres on them.
  // `at` is the clicked card, if any.
  select: (id: number, at?: Point[] | null) => void;
  // Selects a person on the chart, as a step with an arrow key does. The dock
  // and the view do not change.
  step: (id: number) => void;
  // Centres the chart on the person, pinned at `pin` on screen, and selects
  // them.
  makeRoot: (id: number, pin?: Point | null) => void;
  // Selects a person from the Scan viewer. The Scan viewer continues with their
  // citation.
  pick: (row: VolumeCitation) => void;
  // Selects the person and opens their Citation in the Scan viewer, as a list
  // does. The Scan viewer stays open during this.
  toCitation: (personId: number, citationId: number) => void;
  // Opens the Photo in the Photo viewer, after the pending change of the Scan
  // viewer is handled and the Scan viewer is closed.
  openPhoto: (photo: PhotoRow, from?: PhotosFrom) => void;
  // Saves the pending change of the Scan viewer. It throws ApiError for a
  // refusal. A new Citation opens there, with its person selected.
  save: () => Promise<void>;
  // Back or Forward. After the change of the Scan viewer is handled, Root and
  // the Selected person come from `read`. `stay` runs when the edit continues.
  follow: (read: () => UrlView, stay: () => void) => void;
}

// Numbers reads when they start, and tells if the answer of a read is newer
// than all kept answers.
function latestRead() {
  let started = 0;
  let kept = 0;
  return {
    start: () => ++started,
    keeps(read: number) {
      if (read < kept) return false;
      kept = read;
      return true;
    }
  };
}

// The parent Family of each person, and their spouse Families in the given
// order.
function familiesByPerson(families: FamilyRow[]) {
  const parentFamByPerson = new Map<number, FamilyRow>();
  const spouseFamsByPerson = new Map<number, FamilyRow[]>();
  function addSpouse(personId: number | null, fam: FamilyRow) {
    if (personId === null) return;
    const fams = spouseFamsByPerson.get(personId) ?? [];
    spouseFamsByPerson.set(personId, [...fams, fam]);
  }
  for (const fam of families) {
    for (const childId of fam.child_ids) parentFamByPerson.set(childId, fam);
    addSpouse(fam.husband_id, fam);
    addSpouse(fam.wife_id, fam);
  }
  return { families, parentFamByPerson, spouseFamsByPerson };
}

export function openChart(
  api: DatasetApi,
  selected: Selected,
  viewer: Viewer,
  photoViewer: PhotoViewer
): Chart {
  const people = signal<People>({
    persons: new Map(),
    ...familiesByPerson([])
  });
  const loading = signal(true);
  const error = signal<string | null>(null);
  const root = signal<number | null>(null);
  let view = UNDRAWN;

  function known(id: number | null) {
    return id !== null && people.get().persons.has(id);
  }

  // The Selected person, as the dock and the viewer see it.
  function choose(id: number) {
    if (id === selected.id.get()) return;
    void selected.select(id);
    viewer.selected(id);
    photoViewer.selected(id);
  }

  function selectHere(id: number, at: Point[] | null) {
    choose(id);
    view.writeUrl(false);
    view.show(id, at);
  }

  function rerootNow(id: number, pin: Point | null) {
    if (id === root.get()) {
      selectHere(id, null);
      return;
    }
    view.rerooting(pin);
    root.set(id);
    choose(id);
    view.writeUrl(true);
  }

  function select(id: number, at: Point[] | null = null) {
    function go() {
      if (view.draws(id)) selectHere(id, at);
      else rerootNow(id, null);
    }
    if (id === selected.id.get()) go();
    else viewer.leave(go);
  }

  // Root from the URL, else the default, else the first person.
  function startingRoot(id: number | null) {
    if (known(id)) return id;
    if (known(DEFAULT_ROOT_ID)) return DEFAULT_ROOT_ID;
    const first = people.get().persons.keys().next();
    return first.done === true ? null : first.value;
  }

  // Each read gets a number when it starts. The state keeps the answer of a
  // read only when it kept no answer of a later read. Else a slow, older answer
  // could put back old people. The persons and the families have separate
  // counts, because a portrait reads only the persons.
  const personReads = latestRead();
  const familyReads = latestRead();

  // Keeps the read persons and families, each only when no newer read of it was
  // kept. Either can be missing.
  function setPeople(
    persons: { read: number; rows: PersonRow[] } | null,
    families: { read: number; rows: FamilyRow[] } | null
  ) {
    const next = { ...people.get() };
    if (persons !== null && personReads.keeps(persons.read)) {
      next.persons = new Map(persons.rows.map((p) => [p.id, p]));
    }
    if (families !== null && familyReads.keeps(families.read)) {
      Object.assign(next, familiesByPerson(families.rows));
    }
    people.set(next);
  }

  // The current people and their families.
  async function readPeople() {
    const reads = [personReads.start(), familyReads.start()] as const;
    const [persons, families] = await Promise.all([
      api.persons(),
      api.families()
    ]);
    setPeople(
      { read: reads[0], rows: persons },
      { read: reads[1], rows: families }
    );
  }

  async function load(read: () => UrlView) {
    try {
      await readPeople();
      const at = read();
      const id = startingRoot(at.rootId);
      root.set(id);
      if (id === null) return;
      if (id === at.rootId) {
        choose(known(at.selectedId) ? at.selectedId! : id);
      } else {
        choose(id);
        view.writeUrl(false);
      }
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      error.set(err.message);
    } finally {
      loading.set(false);
    }
  }

  return {
    people,
    loading,
    error,
    root,
    attach(next) {
      view = next;
      return () => {
        if (view === next) view = UNDRAWN;
      };
    },
    drawn: () => view.drawn(),
    load,
    async reloadPeople() {
      try {
        const read = personReads.start();
        setPeople({ read, rows: await api.persons() }, null);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
      }
    },
    async added(id) {
      await view.redrawn();
      select(id);
    },
    async relinked() {
      await readPeople();
    },
    async removed(id, next) {
      if (root.get() === id) rerootNow(next, null);
      await readPeople();
      if (selected.id.get() === id) {
        await view.redrawn();
        select(next);
      }
    },
    select,
    step(id) {
      if (!view.draws(id)) {
        select(id);
        return;
      }
      viewer.leave(() => {
        choose(id);
        view.writeUrl(false);
      });
    },
    makeRoot(id, pin = null) {
      viewer.leave(() => {
        rerootNow(id, pin);
      });
    },
    pick(row) {
      viewer.leave(() => {
        const id = viewer.pick(row);
        if (id !== null) select(id);
      });
    },
    toCitation(personId, citationId) {
      viewer.leave(() => {
        const id = viewer.toCitation(personId, citationId);
        if (id !== null) select(id);
      });
    },
    openPhoto(photo, from) {
      viewer.leave(() => {
        viewer.close();
        photoViewer.open(photo, from);
      });
    },
    async save() {
      const id = await viewer.save();
      if (id !== null) select(id);
    },
    follow(read, stay) {
      viewer.leave(() => {
        const at = read();
        const id = at.rootId;
        if (id === null || !known(id)) return;
        choose(known(at.selectedId) ? at.selectedId! : id);
        if (id === root.get()) return;
        // With its own pan, the chart goes to the position of that pan.
        if (!at.panned) view.rerooting(null);
        root.set(id);
      }, stay);
    }
  };
}
