import { expect, test } from 'bun:test';

import type { Change, ChangeWhat, PersonRow } from '@/shared/types';

import {
  byDay,
  changesSummary,
  detailOf,
  doneLabel,
  leadsTo,
  shownChanges,
  topicOf,
  whereLabel,
  whoseLabel
} from './helpers';

const MATTI: PersonRow = {
  id: 1,
  given: 'Matti',
  surname: 'Testinen',
  sex: 'M',
  birth_year: 1770,
  death_year: 1820,
  birth_date: null,
  death_date: null,
  died: true,
  photo_path: null,
  crop: null
};
const PERSONS = new Map([[1, MATTI]]);

const CONVERT: ChangeWhat = {
  kind: 'convert',
  at: 'entry',
  volume: 'I Aa:5',
  image: 232,
  confirmed: false,
  moved: false,
  citations: 1,
  pagePin: null
};

function change(what: ChangeWhat, extra: Partial<Change> = {}): Change {
  return {
    id: 1,
    at: '2026-11-09T12:00:00',
    what,
    on: null,
    who: null,
    via: null,
    ...extra
  };
}

test('says what each was', () => {
  expect(doneLabel(CONVERT)).toBe('Placed the entry');
  // Older Changes, from the time before every Conversion was at the entry.
  expect(doneLabel({ ...CONVERT, at: 'image' })).toBe('Placed on the Image');
  expect(doneLabel({ ...CONVERT, at: 'volume', image: null })).toBe(
    'Placed in the Volume'
  );
  expect(doneLabel({ ...CONVERT, at: 'entry', confirmed: true })).toBe(
    'Confirmed the Match'
  );
  expect(doneLabel({ ...CONVERT, at: 'entry', moved: true })).toBe(
    'Moved the entry'
  );
  expect(doneLabel({ kind: 'move', volume: 'v', image: 1 })).toBe(
    'Moved the entry'
  );
  expect(
    doneLabel({ kind: 'role', volume: 'v', image: 1, from: null, to: 'CHIL' })
  ).toBe('Changed the Role');
  expect(
    doneLabel({ kind: 'event', volume: 'v', image: 1, from: null, to: 'BURI' })
  ).toBe('Changed the kind of entry');
  const discard = { kind: 'discard', volume: 'v', image: 1 } as const;
  expect(doneLabel(discard)).toBe('Discarded the Box');
  expect(doneLabel({ kind: 'import', file: 'tree.ged' })).toBe(
    'Imported tree.ged'
  );
  expect(doneLabel({ kind: 'new-dataset' })).toBe('Started the dataset');
  expect(
    doneLabel({ kind: 'new-dataset', copied: { from: 'Suku', people: 3 } })
  ).toBe('Copied 3 people from Suku');
  expect(doneLabel({ kind: 'addresses-to-places', facts: 2 })).toBe(
    'Moved addresses to places'
  );
  expect(doneLabel({ kind: 'places-tidied', facts: 2 })).toBe(
    'Wrote places one way'
  );
});

test('says where, and what more it did', () => {
  expect(detailOf(CONVERT)).toBe('I Aa:5, Image 232');
  expect(detailOf({ ...CONVERT, citations: 3, pagePin: 463 })).toBe(
    'I Aa:5, Image 232, in 3 Citations, pinned page 463'
  );
  expect(detailOf({ ...CONVERT, at: 'volume', image: null })).toBe('I Aa:5');
  expect(detailOf({ kind: 'import', file: 'a.ged' })).toBeNull();
  expect(detailOf({ kind: 'move', volume: 'I C:1', image: 3 })).toBe(
    'I C:1, Image 3'
  );
  const baptisms = 'I C:1 Syntyneiden ja kastettujen luettelot (1790-1810)';
  expect(
    detailOf({
      kind: 'role',
      volume: baptisms,
      image: 3,
      from: 'FATH',
      to: 'CHIL'
    })
  ).toBe(
    `${detailOf({ kind: 'move', volume: baptisms, image: 3 })}: Father → Child`
  );
  expect(
    detailOf({
      kind: 'role',
      volume: baptisms,
      image: 3,
      from: null,
      to: 'MOTH'
    })
  ).toEndWith(': no Role → Mother');
  expect(
    detailOf({
      kind: 'role',
      volume: 'I C:1',
      image: 3,
      from: '10509:25072564-:0720fd91',
      to: null
    })
  ).toEndWith(': unknown Role → no Role');
  expect(
    detailOf({
      kind: 'role',
      volume: 'I C:1',
      image: 3,
      from: 'WITN',
      to: null
    })
  ).toEndWith(': WITN → no Role');
  expect(
    detailOf({
      kind: 'event',
      volume: 'I C:1',
      image: 3,
      from: 'CHR',
      to: 'BURI'
    })
  ).toBe('I C:1, Image 3: Baptism → Burial');
  expect(
    detailOf({
      kind: 'event',
      volume: 'I C:1',
      image: 3,
      from: null,
      to: 'RESI'
    })
  ).toBe('I C:1, Image 3: Household line');
  expect(detailOf({ kind: 'addresses-to-places', facts: 2311 })).toBe(
    '2311 Facts'
  );
  const switched = {
    kind: 'switch-filming',
    volume: 'I Ab:9',
    from: 455,
    to: 434
  } as const;
  expect(detailOf({ ...switched, stale: 0 })).toBe('I Ab:9, 455 → 434 Images');
  expect(detailOf({ ...switched, stale: 1 })).toBe(
    'I Ab:9, 455 → 434 Images, 1 pin left out'
  );
});

test("names whom it was on, live, or as they were named once they're gone", () => {
  const on = { kind: 'person', personId: 1 } as const;
  expect(whoseLabel(change(CONVERT, { on }), PERSONS)).toStartWith(
    'Matti Testinen ('
  );
  expect(
    whoseLabel(change(CONVERT, { who: 'Maija  /Esimerkki/' }), PERSONS)
  ).toBe('Maija Esimerkki');
  expect(whoseLabel(change({ kind: 'new-dataset' }), PERSONS)).toBeNull();
  expect(whereLabel(change(CONVERT, { on }), PERSONS)).toEndWith(
    ') · I Aa:5, Image 232'
  );
  expect(whereLabel(change({ kind: 'new-dataset' }), PERSONS)).toBe('');
});

test('names only the person of a Tag, not the file of the Photo', () => {
  const on = { kind: 'photo', personId: 1, photoId: 10 } as const;
  const tag = { kind: 'tag', photo: '500047_4573_G.jpg', moved: true } as const;
  expect(whereLabel(change(tag, { on }), PERSONS)).toBe(
    whoseLabel(change(tag, { on }), PERSONS)!
  );
  expect(detailOf({ kind: 'untag', photo: 'a.jpg' })).toBeNull();
  // A Change on the Photo alone names no one and no file.
  const alone = { kind: 'photo', personId: null, photoId: 10 } as const;
  const origin = {
    kind: 'photo',
    did: 'origin',
    photo: 'a.jpg',
    was: 'A',
    now: 'B'
  } as const;
  expect(whereLabel(change(origin, { on: alone }), PERSONS)).toBe('A → B');
  expect(detailOf({ kind: 'photo', did: 'add', photo: 'a.jpg' })).toBeNull();
  expect(
    detailOf({ kind: 'photo', did: 'add', photo: 'a.jpg', origin: 'Albumi' })
  ).toBe('Albumi');
  expect(detailOf({ kind: 'portrait', photo: 'a.jpg' })).toBeNull();
  // Once the Photo is gone, the row names its file.
  expect(whereLabel(change(origin), PERSONS)).toBe('a.jpg · A → B');
  expect(whereLabel(change(tag, { who: 'Maija' }), PERSONS)).toBe(
    'Maija · 500047_4573_G.jpg'
  );
  const deleted: ChangeWhat = {
    kind: 'photo',
    did: 'delete',
    photo: 'a.jpg',
    people: 0
  };
  expect(whereLabel(change(deleted), PERSONS)).toBe('a.jpg');
});

test('names the title of a Photo before and after, and its new description', () => {
  const what = { kind: 'photo', photo: 'a.jpg' } as const;
  const title = { ...what, did: 'title', was: 'A', now: 'B' } as const;
  expect(doneLabel(title)).toBe('Set the title of a photo');
  expect(detailOf(title)).toBe('A → B');
  const cleared = {
    ...what,
    did: 'description',
    was: 'Kesä',
    now: null
  } as const;
  expect(doneLabel(cleared)).toBe('Removed the description of a photo');
  expect(detailOf(cleared)).toBe('Kesä');
  const described = { ...cleared, now: 'Talvi' } as const;
  expect(detailOf(described)).toBe('Talvi');
  // A row on a Photo names its title, unless the title is its detail.
  const on = { kind: 'photo', personId: null, photoId: 10 } as const;
  const titles = new Map([[10, 'Sauna']]);
  expect(whereLabel(change(described, { on }), PERSONS, titles)).toBe(
    'Sauna · Talvi'
  );
  expect(whereLabel(change(title, { on }), PERSONS, titles)).toBe('A → B');
});

test('shows the date of a Photo as the app shows dates', () => {
  const what = { kind: 'photo', photo: 'a.jpg' } as const;
  const date = { ...what, did: 'date', was: 'ABT 1937', now: '1938' } as const;
  expect(doneLabel(date)).toBe('Set the date of a photo');
  expect(detailOf(date)).toBe('n. 1937 → 1938');
  const place = { ...what, did: 'place', was: null, now: 'Juva' } as const;
  expect(detailOf(place)).toBe('Juva');
});

test('leads to what it was on, but nowhere from nothing or a stale Image', () => {
  const citation = {
    kind: 'citation',
    personId: 1,
    citationId: 11,
    source: null,
    reference: null
  } as const;
  expect(leadsTo(change(CONVERT, { on: citation }))).toEqual(citation);
  expect(leadsTo(change(CONVERT))).toBeNull();
  const photo = { kind: 'photo', personId: 1, photoId: 10 } as const;
  expect(leadsTo(change(CONVERT, { on: photo }))).toEqual(photo);
  const image = {
    kind: 'image',
    volumeId: '201',
    volume: 'I Aa:201',
    image: 18,
    fileId: '201-f18',
    personId: null
  } as const;
  expect(
    leadsTo(change(CONVERT, { on: { ...image, stale: true } }))
  ).toBeNull();
});

test('runs them by day: today, yesterday, then the date', () => {
  const now = new Date('2026-11-09T18:00:00');
  function at(iso: string, id: number) {
    return change({ kind: 'new-dataset' }, { id, at: iso });
  }
  const days = byDay(
    [
      at('2026-11-09T12:00:00', 4),
      at('2026-11-09T08:00:00', 3),
      at('2026-11-08T12:00:00', 2),
      at('2026-10-23T12:00:00', 1)
    ],
    now
  );
  expect(days.map((d) => [d.day, d.changes.map((c) => c.id)])).toEqual([
    ['Today', [4, 3]],
    ['Yesterday', [2]],
    ['23 Oct 2026', [1]]
  ]);
});

test('says what was done to a Fact, and what it said before and after', () => {
  function fact(
    did: 'add' | 'edit' | 'delete',
    was: string | null,
    now: string | null
  ) {
    return { kind: 'fact', did, tag: 'OCCU', was, now } as const;
  }
  expect(doneLabel(fact('add', null, 'torppari'))).toBe('Added an occupation');
  expect(doneLabel({ ...fact('add', null, '1757'), tag: 'BIRT' })).toBe(
    'Added a birth'
  );
  expect(doneLabel(fact('edit', 'torppari', 'talollinen'))).toBe(
    'Changed the occupation'
  );
  expect(detailOf(fact('edit', 'torppari', 'talollinen'))).toBe(
    'torppari → talollinen'
  );
  expect(doneLabel(fact('delete', 'torppari', null))).toBe(
    'Deleted the occupation'
  );
  expect(detailOf(fact('delete', 'torppari', null))).toBe('torppari');
  expect(detailOf(fact('add', null, null))).toBeNull();
});

test('says what was done to a note, and the Fact of the note', () => {
  function note(
    did: 'add' | 'edit' | 'delete',
    tag: string | null,
    was: string | null,
    now: string | null
  ) {
    return { kind: 'note', did, tag, was, now } as const;
  }
  expect(doneLabel(note('add', null, null, 'Lehdessä'))).toBe('Added a note');
  expect(doneLabel(note('add', 'BIRT', null, 'Kotona'))).toBe(
    'Added a note to the birth'
  );
  expect(doneLabel(note('edit', 'BIRT', 'Kotona', 'Pappilassa'))).toBe(
    'Changed the note of the birth'
  );
  expect(detailOf(note('edit', 'BIRT', 'Kotona', 'Pappilassa'))).toBe(
    'Kotona → Pappilassa'
  );
  expect(doneLabel(note('delete', null, 'Lehdessä', null))).toBe(
    'Deleted the note'
  );
});

test('says which Fact a Citation was made to support, or no longer', () => {
  const add = {
    kind: 'support',
    did: 'add',
    tag: 'CHR',
    fact: '12.3.1795 · Juva'
  } as const;
  expect(doneLabel(add)).toBe('Cited for the christening');
  expect(doneLabel({ ...add, did: 'remove' })).toBe(
    'Took back the citation for the christening'
  );
  expect(detailOf(add)).toBe('12.3.1795 · Juva');
});

test('says whose relative a person was added as', () => {
  const added = {
    kind: 'person',
    did: 'add',
    relation: 'father',
    of: 'Juho Esimerkki'
  } as const;
  expect(doneLabel(added)).toBe('Added as father');
  expect(detailOf(added)).toBe('of Juho Esimerkki');
  expect(doneLabel({ ...added, did: 'link' })).toBe('Linked as father');
  const unlinked = {
    ...added,
    did: 'unlink',
    relation: 'spouse',
    of: ''
  } as const;
  expect(doneLabel(unlinked)).toBe('Removed as spouse');
  expect(detailOf(unlinked)).toBeNull();
  const deleted = { kind: 'person', did: 'delete' } as const;
  expect(doneLabel(deleted)).toBe('Deleted the person');
  expect(detailOf(deleted)).toBeNull();
  const edited = {
    kind: 'person',
    did: 'edit',
    was: 'Matti Esimerkki, male',
    now: 'Matti Malli, male'
  } as const;
  expect(doneLabel(edited)).toBe('Changed the name');
  expect(detailOf(edited)).toBe('Matti Esimerkki, male → Matti Malli, male');
});

test('puts each Change under the people, the sources, the photos or the dataset', () => {
  expect(topicOf({ kind: 'person', did: 'delete' })).toBe('people');
  expect(
    topicOf({ kind: 'note', did: 'add', tag: null, was: null, now: 'x' })
  ).toBe('people');
  expect(topicOf(CONVERT)).toBe('sources');
  expect(
    topicOf({ kind: 'support', did: 'add', tag: 'BIRT', fact: null })
  ).toBe('sources');
  expect(topicOf({ kind: 'tag', photo: 'a.jpg', moved: false })).toBe('photos');
  expect(topicOf({ kind: 'portrait', photo: 'a.jpg' })).toBe('photos');
  expect(topicOf({ kind: 'import', file: 'a.ged' })).toBe('dataset');
});

test('shows the Changes of one topic, or all of them', () => {
  const tag = change({ kind: 'tag', photo: 'a.jpg', moved: false });
  const all = [change(CONVERT), tag, change({ kind: 'new-dataset' })];
  expect(shownChanges(all, null)).toEqual(all);
  expect(shownChanges(all, 'photos')).toEqual([tag]);
  expect(shownChanges(all, 'people')).toEqual([]);
});

test('counts the shown Changes, and all of them under a filter', () => {
  expect(changesSummary(1, 1)).toBe('1 Change');
  expect(changesSummary(48, 48)).toBe('48 Changes');
  expect(changesSummary(12, 48)).toBe('12 of 48 Changes');
});
