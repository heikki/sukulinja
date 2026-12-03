// Tests the start of the Entry pane at a Box: its guessed Event, its people,
// and the dates and text of a placed reference.

import { expect, test } from 'bun:test';

import { recordTyped } from '@/client/state/viewer/entry-lines';
import { plainRecord } from '@/common/record-text';
import type {
  CitationRow,
  FamilyRow,
  Link,
  PersonRow,
  RecordView,
  VolumeCitation
} from '@/common/types';

import { newStart, placeStart } from './entry-start';

const BOX = { left: 100, top: 400, width: 500, height: 50 };
const AT = { volumeId: '203', volume: 'I C:1', url: '' };
const BAPTISMS = 'I C:1 Syntyneiden ja kastettujen luettelot (1790-1810)';
const COMMUNION = 'I Aa:1 Pää- ja rippikirjat (1790-1796)';

function person(id: number, sex: string): PersonRow {
  return {
    id,
    given: `P${id}`,
    surname: 'Esimerkki',
    sex,
    birth_year: null,
    death_year: null,
    birth_date: null,
    death_date: null,
    died: false,
    photo_path: null,
    crop: null
  };
}

// A child (1) of a father (2) and a mother (3), and person 4, who is not a
// relative.
const BORN: FamilyRow = { id: 1, husband_id: 2, wife_id: 3, child_ids: [1] };
const IX = {
  persons: new Map([
    [1, person(1, 'M')],
    [2, person(2, 'M')],
    [3, person(3, 'F')],
    [4, person(4, 'F')]
  ]),
  parentFamByPerson: new Map([[1, BORN]]),
  spouseFamsByPerson: new Map([
    [2, [BORN]],
    [3, [BORN]]
  ])
};

function row(
  id: number,
  personId: number,
  link: Link,
  more: Partial<CitationRow> = {}
): VolumeCitation {
  return {
    personId,
    citation: {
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
      entryId: null,
      event: null,
      fields: null,
      role: null,
      ...more
    },
    link
  };
}

const ON_7: Link = {
  ...AT,
  precision: 'image',
  image: 7,
  certainty: 'estimated'
};
const ABOVE: Link = {
  ...AT,
  precision: 'entry',
  image: 7,
  box: { ...BOX, top: 100 },
  certainty: 'hand'
};

test("a new Entry's Event is its Book's, or the Entry's above it", () => {
  const at = { volume: COMMUNION, rows: [], image: 7, box: BOX };
  expect(newStart(at, null, IX).event).toBe('RESI');
  const above = row(9, 4, ABOVE, { entryId: 5, event: 'BURI' });
  expect(newStart({ ...at, rows: [above] }, null, IX).event).toBe('BURI');
});

test('a new Entry names the Selected person as its Event places them, but not one citing the Image', () => {
  const at = { volume: BAPTISMS, rows: [], image: 7, box: BOX };
  expect(newStart(at, 1, IX)).toEqual({
    event: 'CHR',
    people: [
      { personId: 1, role: 'CHIL' },
      { personId: 2, role: 'FATH' },
      { personId: 3, role: 'MOTH' }
    ],
    fields: { date: '', lifeDate: '', place: '', page: '' },
    text: ''
  });
  const citing = { ...at, rows: [row(9, 2, ON_7)] };
  expect(newStart(citing, 1, IX).people).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' }
  ]);
  expect(newStart(at, null, IX).people).toEqual([]);
});

// The baptism of the child, as MyHeritage gives it. The child (1) and its
// mother (3) cite it, both with an Estimate on Image 7.
function baptism() {
  const record: RecordView = {
    name: 'Juho',
    fields: [{ label: 'Ristiäiset', value: '3. Maalis 1795 - Juva' }],
    household: []
  };
  return { record, recordKey: 'url 9001' };
}

test("a placed reference names everyone citing its record, its own person first, with its record's dates and text", () => {
  const { record, recordKey } = baptism();
  const own = row(11, 1, ON_7, { recordKey, record });
  const mother = row(12, 3, ON_7, { recordKey, record });
  const at = { volume: BAPTISMS, rows: [mother, own], image: 7, box: BOX };
  const start = placeStart(at, own.citation, 4, IX);
  expect(start).toEqual({
    event: 'CHR',
    people: [
      { personId: 1, role: 'CHIL' },
      { personId: 3, role: 'MOTH' }
    ],
    fields: recordTyped('CHR', record),
    text: plainRecord(record) ?? ''
  });
  expect(start.fields.date).toBe('3.3.1795');
});

test("a placed reference the Volume's citations don't list names the Selected person as its own", () => {
  const { record, recordKey } = baptism();
  const at = { volume: COMMUNION, rows: [], image: 7, box: BOX };
  const citation = { id: 11, recordKey, record };
  expect(placeStart(at, citation, 4, IX).people).toEqual([
    { personId: 4, role: null }
  ]);
  expect(placeStart(at, citation, null, IX).people).toEqual([]);
});
