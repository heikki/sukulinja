import { describe, expect, test } from 'bun:test';

import { volumeOf } from '@/server/books/astia/astia';
import type { Volume } from '@/server/books/astia/astia';

import { astiaHasBook, listArchive } from './archive-books';
import type { ArchiveVolume } from './archive-books';
import type { SshyLink } from './links';
import type { SshyBook } from './pages';

const ARCHIVE = '10';

function book(
  id: string,
  kind: string,
  [from, to]: [number, number],
  code: string,
  film = 'MKO1'
): SshyBook {
  return { id, images: 10, kind, years: { from, to }, film, code };
}

function volumesOf(labels: string[], digitized: string[] = []) {
  return labels.map((label) =>
    volumeOf({
      id: label,
      level: 'file',
      label,
      digitized: digitized.includes(label)
    })
  );
}

// A used Volume with these books at SSHY.
function link(ids: string[], own: Partial<SshyLink> = {}): SshyLink {
  const books = ids.map((id) => ({ id, images: [1] }));
  return { label: '', books, astiaHas: false, asked: '', ...own };
}

function listed(
  volumes: Volume[],
  books: SshyBook[],
  kept: Record<string, SshyLink> = {}
) {
  return listArchive({
    id: ARCHIVE,
    volumes,
    books,
    kept: new Map(Object.entries(kept))
  });
}

function idsOf(of: ArchiveVolume | undefined) {
  return (of?.books ?? []).map((b) => b.id);
}

describe('the books of a listed Volume', () => {
  // The ids of the matched books, for each label.
  function matched(labels: string[], books: SshyBook[]) {
    const list = listed(volumesOf(labels), books);
    return labels.map((id) => idsOf(list.find((l) => l.volume.id === id)));
  }

  function found(label: string, books: SshyBook[]) {
    return matched([label], books)[0];
  }

  test('have its archival code and its years', () => {
    const books = [
      book('1', 'lastenkirja', [1880, 1889], 'I Ab:6'),
      book('2', 'lastenkirja', [1890, 1899], 'I Ab:7'),
      book('3', 'rippikirja', [1890, 1899], 'I Aa:7'),
      book('4', 'lastenkirja', [1790, 1799], 'I Ab:7'),
      book('5', 'lastenkirja', [1890, 1899], '')
    ];
    const label = 'I Ab:7 Lastenkirjat (1890-1899)';
    expect(found(label, books)).toEqual(['2']);
  });

  test('can be many, in the order of SSHY', () => {
    const books = [
      book('1', 'syntyneet', [1873, 1886], 'I C:4'),
      book('2', 'syntyneet', [1887, 1890], 'I C:4'),
      book('3', 'vihityt', [1873, 1886], 'I C: 4')
    ];
    expect(found('I C:4 Luettelot (1873-1890)', books)).toEqual([
      '1',
      '2',
      '3'
    ]);
  });

  test('leave out a range of codes, and the film of a photographed book', () => {
    const books = [
      book('1', 'rippikirja', [1880, 1889], 'I Aa:8'),
      book('2', 'rippikirja', [1880, 1889], 'I Aa:8', 'AP'),
      book('3', 'rippikirja', [1880, 1899], 'I Aa:8-9')
    ];
    expect(found('I Aa:8 Rippikirjat (1880-1889)', books)).toEqual(['2']);
  });

  test('have codes that the sites write in other ways', () => {
    const books = [
      book('1', 'lastenkirja', [1890, 1895], 'IA.b:12'),
      book('2', 'vihityt', [1876, 1890], 'I Eb:6'),
      book('3', 'vihityt', [1891, 1897], 'I Eb:6'),
      book('4', 'vihityt', [1722, 1755], 'I Eba:2')
    ];
    expect(
      matched(
        [
          'I Ab:12 Lastenkirjat (1890-1899)',
          'Eb:6 Vihittyjen luettelot (1876-1897)',
          'I Eba:2 Vihittyjen luettelot (1722-1755)'
        ],
        books
      )
    ).toEqual([['1'], ['2', '3'], ['4']]);
  });

  test('are not a lastenkirja with the code of a rippikirja', () => {
    const books = [
      book('1', 'rippikirja', [1890, 1899], 'I Aa:2'),
      book('2', 'lastenkirja', [1890, 1899], 'I Aa:2')
    ];
    expect(
      matched(
        ['I Aa:2 Pää- ja rippikirjat (1890-1899)', 'Lastenkirjat (1890-1899)'],
        books
      )
    ).toEqual([['1'], ['2']]);
  });

  test('are found by the kind and the years when a code is missing', () => {
    const books = [
      book('1', 'syntyneet', [1862, 1879], ''),
      book('2', 'lastenkirja', [1876, 1880], 'I Ab:8', 'AP'),
      book('3', 'lastenkirja', [1876, 1880], '', 'MKO2'),
      book('4', 'syntyneet-vihityt', [1800, 1810], '')
    ];
    expect(
      matched(
        [
          'I C:8 Syntyneiden ja kastettujen luettelot (1862-1879)',
          'Lastenkirjat (1876-1880)',
          'Syntyneiden ja kastettujen luettelot (1800-1810)'
        ],
        books
      )
    ).toEqual([['1'], ['2'], []]);
  });

  test('can follow one another to have the years', () => {
    const label = 'I C:10 Syntyneiden ja kastettujen luettelot (1890-1905)';
    const first = book('1', 'syntyneet', [1890, 1900], '');
    const second = book('2', 'syntyneet', [1901, 1905], '');
    expect(found(label, [second, first])).toEqual(['1', '2']);
    expect(found(label, [first])).toEqual([]);
    const gap = book('3', 'syntyneet', [1903, 1905], '');
    expect(found(label, [first, gap])).toEqual([]);
    expect(found(label, [first, second, gap])).toEqual([]);
  });

  test('are in no part of the same years', () => {
    const first = 'I Aa:25 Rippikirjat, I Aho - Niemi (1869-1878)';
    const second = 'I Aa:26 Rippikirjat, II Oja - Salo (1869-1878)';
    const one = book('1', 'rippikirja', [1869, 1878], '');
    const two = book('2', 'rippikirja', [1869, 1878], '', 'MKO2');
    const original = book('4', 'rippikirja', [1869, 1878], '', 'AP');
    function parted(books: SshyBook[]) {
      return listed(volumesOf([first, second]), books)
        .slice(2)
        .flatMap(idsOf);
    }
    expect(matched([first, second], [one])).toEqual([[], []]);
    expect(parted([one])).toEqual(['1']);
    expect(parted([original, two])).toEqual(['4', '2']);
    // The originals are all the parts, so the films are the same books.
    const other = book('5', 'rippikirja', [1869, 1878], '', 'AP_II');
    expect(parted([original, other, one, two])).toEqual(['4', '5']);
    // The book can be the one with two kinds.
    const both = 'Rippikirja ja lastenkirja (1869-1878)';
    const unsure = listed(volumesOf([first, both]), [one]);
    expect(unsure.map(idsOf)).toEqual([[], []]);
    // The code of a book tells its part.
    const coded = book('3', 'rippikirja', [1869, 1878], 'I Aa:25');
    expect(matched([first, second], [coded, two])).toEqual([['3'], ['2']]);
    // The book can be the part that Astia has.
    const half = listed(volumesOf([first, second], [first]), [one]);
    expect(half.map(idsOf)).toEqual([[], []]);
  });

  test('are not guessed when more than one fits', () => {
    const one = book('1', 'rippikirja', [1881, 1890], '');
    const two = book('2', 'rippikirja', [1881, 1890], '');
    const label = 'Rippikirjat, I (1881-1890)';
    expect(found(label, [one, two])).toEqual([]);
    // The code tells that the book is another Volume.
    const other = book('3', 'rippikirja', [1881, 1890], 'I Aa:9');
    expect(found('I Aa:8 Rippikirjat (1881-1890)', [other])).toEqual([]);
  });

  test('are not guessed for a part of the Volume, or for two Volumes', () => {
    const years: [number, number] = [1800, 1810];
    const births = book('1', 'syntyneet', years, '');
    const banns = book('2', 'kuulutetut', years, '');
    expect(
      found('I C:4 Syntyneiden ja kuolleiden luettelot (1800-1810)', [births])
    ).toEqual([]);
    expect(found('Vihittyjen luettelot (1800-1810)', [banns])).toEqual([]);
    expect(found('Kuulutettujen luettelot (1800-1810)', [banns])).toEqual([
      '2'
    ]);
    const row = [
      book('3', 'rippikirja', [1800, 1809], ''),
      book('4', 'rippikirja', [1810, 1820], ''),
      book('5', 'rippikirja', [1821, 1830], '')
    ];
    expect(
      matched(['Rippikirjat (1800-1820)', 'Rippikirjat (1810-1830)'], row)
    ).toEqual([[], []]);
  });
});

describe('a Volume of its own', () => {
  // The labels of these Volumes. `used` has the books of a used Volume of another
  // archive.
  function labels(of: string[], books: SshyBook[], used: string[] = []) {
    return listed(volumesOf(of), books, { other: link(used) })
      .slice(of.length)
      .map(({ volume }) => volume.label);
  }

  test('a book with a code that Astia does not list is a Volume', () => {
    const books = [
      book('1', 'rippikirja', [1900, 1909], 'I Aa:37'),
      book('2', 'rippikirja', [1910, 1919], 'I Aa:38'),
      book('3', 'syntyneet', [1905, 1905], 'IC:11')
    ];
    expect(
      labels(['I Aa:37 Rippikirjat (1900-1909)', 'I C:10 (1885-1899)'], books)
    ).toEqual([
      'I Aa:38 Rippikirja (1910-1919)',
      'I C:11 Syntyneet (1905-1905)'
    ]);
  });

  test('a book that can be a Volume of Astia is left out', () => {
    const births = book('4', 'syntyneet', [1880, 1889], 'I C:4');
    expect(labels([], [births])).toHaveLength(1);
    expect(labels([], [births], ['4'])).toEqual([]);
    // No code in Astia, but the same kind and the same time.
    expect(labels(['Syntyneiden luettelot (1885-1899)'], [births])).toEqual([]);
    expect(
      labels(['Syntyneiden luettelot (1890-1899)'], [births])
    ).toHaveLength(1);
  });

  test('a book without one code, and a kind that the app does not show, are left out', () => {
    expect(
      labels(
        [],
        [
          book('5', 'rippikirja', [1910, 1919], ''),
          book('6', 'rippikirja', [1910, 1919], 'I Aa:38-39'),
          book('7', 'kuolleet', [1910, 1919], 'I F:9'),
          book('8', 'vihityt', [1910, 1919], 'I Eb:4', 'MKO1'),
          book('9', 'vihityt', [1910, 1919], 'I Eb:4', 'AP')
        ]
      )
    ).toEqual(['I Eb:4 Vihityt (1910-1919)']);
  });

  test('a film of a photographed original is left out, also when its years differ by one', () => {
    const original = book('10', 'rippikirja', [1900, 1909], 'I Aa:30', 'AP_I');
    const film = book(
      '11',
      'rippikirja',
      [1900, 1910],
      'I Aa:30',
      'MKO374-394'
    );
    const other = book(
      '12',
      'rippikirja',
      [1900, 1910],
      'I Aa:31',
      'MKO395-409'
    );
    expect(labels([], [original, film, other])).toEqual([
      'I Aa:30 Rippikirja (1900-1909)',
      'I Aa:31 Rippikirja (1900-1910)'
    ]);
  });

  test('the same code for a much older Volume is another book', () => {
    const parts = ['I Aa:19-I', 'I Aa:19-II'].map((code, i) =>
      book(`${i}`, 'rippikirja', [1911, 1920], code, 'AP')
    );
    // The film of another part is another book.
    parts[1]!.film = 'MKO1';
    const old = 'I Aa:19 Rippikirjat (1843-1851)';
    const found = ['I Aa:19-I Rippikirja (1911-1920)'];
    expect(labels([old], parts)).toEqual([
      ...found,
      'I Aa:19-II Rippikirja (1911-1920)'
    ]);
    const volume = { id: '1', level: 'file', digitized: true };
    expect(astiaHasBook([volumeOf({ ...volume, label: old })], found[0]!)).toBe(
      false
    );
    const now = volumeOf({
      ...volume,
      label: 'I Aa:19 Rippikirjat (1911-1920)'
    });
    expect(astiaHasBook([now], found[0]!)).toBe(true);
  });

  test('Astia has a book without a code when it has all its parts', () => {
    const label = 'Rippikirja, MKO166-205 (1890-1899)';
    function parts(...digitized: boolean[]) {
      return digitized.map((done, i) =>
        volumeOf({
          id: `${i}`,
          level: 'file',
          label: `I Aa:${i + 1} Rippikirjat (1890-1899)`,
          digitized: done
        })
      );
    }
    expect(astiaHasBook(parts(true, false), label)).toBe(false);
    expect(astiaHasBook(parts(true, true), label)).toBe(true);
    expect(astiaHasBook([], label)).toBe(false);
  });
});

describe('a used book', () => {
  const first = 'I Aa:31 Rippikirjat, I Aho - Niemi (1890-1899)';
  const second = 'I Aa:32 Rippikirjat, II Oja - Salo (1890-1899)';
  const whole = book('300', 'rippikirja', [1890, 1899], '');

  function ids(list: ArchiveVolume[]) {
    return list.map((l) => [l.volume.id, l.volume.digitized, idsOf(l)]);
  }

  test('stays in its Volume when Astia lists another part', () => {
    const kept = { [first]: link(['300']) };
    expect(ids(listed(volumesOf([first]), [whole], kept))).toEqual([
      [first, true, []]
    ]);
    expect(ids(listed(volumesOf([first, second]), [whole], kept))).toEqual([
      [first, true, []],
      [second, false, []]
    ]);
  });

  test('stays a Volume of its own when it fits a listed Volume later', () => {
    const label = 'Rippikirja, MKO1 (1890-1899)';
    const kept = { 'sshy-300': link(['300'], { label, archive: ARCHIVE }) };
    expect(ids(listed(volumesOf([first]), [whole], kept))).toEqual([
      [first, false, []],
      ['sshy-300', true, []]
    ]);
  });
});
