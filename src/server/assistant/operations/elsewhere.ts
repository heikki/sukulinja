// These operations read the other datasets of the install. They list the
// datasets, the people of one dataset that this tree does not have, and one
// such person. A person from one export has the same UID in both datasets. So
// the tools can find the twin of each person here. A person added in the app
// has no such twin. For that person, Claude decides by name and years. The
// last operation proposes a sync from another dataset. The sync finds the
// twins itself (datasets/sync).

import { nameOf } from '@/server/assistant/tree-view';
import type { PersonRef, TreeView } from '@/server/assistant/tree-view';
import { folded } from '@/server/common/text';
import { syncLines } from '@/server/datasets/sync/words';
import { factKindLabel, factWords } from '@/shared/facts';
import { isSyncPart, SYNC_PARTS } from '@/shared/operations/sync';
import type { SyncPart } from '@/shared/operations/sync';

import { readOperation, writeOperation } from './operation';
import { formFields, relativesOf } from './persons';

// The number of missing people on one page.
const PAGE = 40;
// The maximum number of possible matches here for one missing person.
const MAX_LIKELY = 3;
// The maximum difference in years between two births of possibly the same
// person.
const NEAR_YEARS = 2;

function twinsOf(here: TreeView, there: TreeView) {
  const byUid = new Map<string, number>();
  for (const [id, uid] of here.services.tree.uids()) byUid.set(uid, id);
  const twins = new Map<number, number>();
  for (const [id, uid] of there.services.tree.uids()) {
    const twin = byUid.get(uid);
    if (twin !== undefined) twins.set(id, twin);
  }
  return twins;
}

// The list gives the people here who may be the person there. They have
// the same name, and their births are at most NEAR_YEARS apart, or one
// birth is unknown. A person with no name gets no list.
function likelyHere(here: TreeView, p: PersonRef) {
  if (p.name === nameOf({ given: null, surname: null })) return [];
  const name = folded(p.name);
  return [...here.persons.values()]
    .filter((h) => {
      if (folded(nameOf(h)) !== name || here.hidden(h.id)) return false;
      return (
        p.born === null ||
        h.birth_year === null ||
        Math.abs(h.birth_year - p.born) <= NEAR_YEARS
      );
    })
    .slice(0, MAX_LIKELY)
    .map((h) => here.ref(h.id));
}

// It gives an error when there is no such dataset.
function opened(here: TreeView, slug: string) {
  const there = here.elsewhere(slug);
  if (there === null) return { error: 'No such other dataset.' };
  const twins = twinsOf(here, there);
  function ref(id: number) {
    const r = there!.ref(id);
    if (typeof r === 'string') return r;
    const twin = twins.get(id);
    return { ...r, here: twin === undefined ? null : here.ref(twin) };
  }
  return { there, twins, ref };
}

export const otherDatasets = readOperation<Record<string, never>>({
  name: 'other_datasets',
  // The API takes no more strict tools (MAX_STRICT).
  strict: false,
  description:
    "Lists the app's other datasets (trees), by slug and name, for reading people from one with missing_people and other_person.",
  input: {
    type: 'object',
    properties: {},
    required: [],
    additionalProperties: false
  },
  label: () => 'Listing the other datasets',
  run: async (view) => ({ datasets: await view.others() })
});

interface Missing {
  dataset: string;
  offset: number;
}

export const missingPeople = readOperation<Missing>({
  name: 'missing_people',
  // The API takes no more strict tools (MAX_STRICT).
  strict: false,
  description: `The people of another dataset that this tree lacks, ${PAGE} at a time from \`offset\`, with how many in all. A person with the same UID in both (both datasets made from one export that gives UIDs, as MyHeritage's does) isn't listed; each relative listed says who they are here (\`here\`), or null for no twin. A person added by hand has no twin by UID, so each listed one comes with \`likelyHere\`: people here with the same name and births at most ${NEAR_YEARS} years apart. Judge from those, and from other_person and person, whether they are here already. People who may be living are left out and only counted.`,
  input: {
    type: 'object',
    properties: {
      dataset: { type: 'string', description: 'The slug' },
      offset: { type: 'integer' }
    },
    required: ['dataset', 'offset'],
    additionalProperties: false
  },
  label: () => 'Comparing with the other dataset',
  run(view, { dataset, offset }) {
    const o = opened(view, dataset);
    if ('error' in o) return o;
    const { there, twins, ref } = o;
    let leftOut = 0;
    const missing = [...there.persons.keys()].filter((id) => {
      if (twins.has(id)) return false;
      if (there.hidden(id)) leftOut += 1;
      return !there.hidden(id);
    });
    const from = Math.max(0, offset);
    return {
      missing: missing.length,
      sameByUid: twins.size,
      leftOutAsMaybeLiving: leftOut,
      people: missing.slice(from, from + PAGE).map((id) => {
        const p = there.ref(id);
        if (typeof p === 'string') throw new Error('A hidden person is listed');
        const { parents, spouses, children } = relativesOf(there, id, ref);
        return {
          ...p,
          sex: there.persons.get(id)!.sex,
          parents,
          spouses,
          children,
          likelyHere: likelyHere(view, p)
        };
      })
    };
  }
});

interface Other {
  dataset: string;
  id: number;
}

export const otherPerson = readOperation<Other>({
  name: 'other_person',
  // The API takes no more strict tools (MAX_STRICT).
  strict: false,
  description:
    "One person of another dataset by their id there: their sex, their own facts and their marriages' (with each one's kind, tag, and its date, place, address, value and type as the app's form takes them), and their parents, spouses and children, each with who they are here by UID (`here`, null for no twin). Sources aren't given.",
  input: {
    type: 'object',
    properties: {
      dataset: { type: 'string', description: 'The slug' },
      id: { type: 'integer' }
    },
    required: ['dataset', 'id'],
    additionalProperties: false
  },
  label: (view, i) => {
    const name = view.elsewhere(i.dataset)?.nameOf(i.id) ?? `person ${i.id}`;
    return `Reading ${name} of the other dataset`;
  },
  run(view, { dataset, id }) {
    const o = opened(view, dataset);
    if ('error' in o) return o;
    const { there, ref } = o;
    if (!there.persons.has(id) || there.hidden(id)) {
      return { error: 'No such person there, or they may be living.' };
    }
    const details = there.services.personDetails(id);
    if (details === null) return { error: 'No such person there.' };
    const p = ref(id);
    if (typeof p === 'string') return { error: p };
    const { parents, spouses, children } = relativesOf(there, id, ref);
    return {
      ...p,
      sex: details.sex,
      facts: details.facts.map((f) => ({
        kind: f.type ?? factKindLabel(f.tag),
        tag: f.tag,
        marriage: f.familyId !== null,
        says: factWords(f),
        ...formFields(f)
      })),
      parents,
      spouses,
      children
    };
  }
});

interface Sync {
  dataset: string;
  part: SyncPart;
}

const PART_WORDS: Record<SyncPart, string> = {
  people: 'people and Facts',
  sources: 'sources and Citations',
  photos: 'Photos and Tags'
};

export const syncFromDataset = writeOperation<Sync>({
  name: 'sync_from_dataset',
  // The API takes no more strict tools (MAX_STRICT).
  strict: false,
  // The label tells the dataset and the changes. A reason adds nothing to it.
  reason: false,
  description:
    "Proposes one part of a sync that makes this tree the same as another dataset (the other dataset is the model and doesn't change). Part `people`: people there that connect to this tree come here in their places, with their facts; names, sexes, facts and the notes of people and facts here become as there; and facts, people and family places here that the other lacks are removed. Part `sources`: sources, church-book entries and the citations of people here become as there, with the facts they support. Part `photos`: photos there come here, the tags and other links of people on them become as there, and photos here that the other lacks are removed. It pairs people by UID, and people added by hand in both by name, birth year and family. It brings no notes of sources or citations. The app backs this dataset up first. Propose each part, in the order people, sources, photos, as its own item so the user can untick one, unless the user asks for only one part. The labels of the later items count before the people item runs, so it can bring more. Use it, not add_relative or edit_fact one by one, when the user asks to bring the changes, the missing people or the photos of another dataset; the item's label tells what it will change.",
  input: {
    type: 'object',
    properties: {
      dataset: { type: 'string', description: 'The slug' },
      part: { type: 'string', enum: [...SYNC_PARTS] }
    },
    required: ['dataset', 'part'],
    additionalProperties: false
  },
  asks(view, { dataset, part }) {
    const there = view.elsewhere(dataset);
    if (there === null) return { rejected: 'No such other dataset.' };
    if (!isSyncPart(part)) return { rejected: 'No such part.' };
    const choice = { from: dataset, parts: [part] };
    const report = view.services.sync.preview(
      there.services.syncSource(),
      choice
    );
    const lines = syncLines(report);
    return {
      operation: 'syncFrom',
      body: { dataset, parts: [part] },
      label: `Make the ${PART_WORDS[part]} the same as in ${dataset}:`,
      ...(lines.length === 0
        ? { lines: ['nothing to change'], changesNothing: true }
        : { lines })
    };
  }
});
