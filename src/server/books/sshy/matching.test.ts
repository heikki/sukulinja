import { describe, expect, test } from 'bun:test';

import { volumeOf } from '@/server/books/astia/astia';

import { matchBooks, parishOf } from './matching';
import type { SshyBook } from './pages';

describe('the parish of an archive', () => {
  const parishes = [
    'Haukivuori',
    'Joroinen',
    'Kauhava',
    'Juva - Jockas',
    'Mikkeli - S:t Michel',
    'Mikkelin tuomiokirkkosrk',
    'Pieksämäki'
  ].map((name, i) => ({ id: String(i + 1), name }));

  function found(title: string | null, spellings: string[] = []) {
    return parishOf({ title, spellings }, parishes)?.name ?? null;
  }

  test('is found by a spelling', () => {
    expect(found(null, ['Mikkelin maaseurakunta', 'Mikkeli'])).toBe(
      'Mikkeli - S:t Michel'
    );
    expect(found(null, ['Pieksamaki'])).toBe('Pieksämäki');
    expect(found(null, ['Jockas'])).toBe('Juva - Jockas');
  });

  test('is found by the title of the archive', () => {
    expect(found('Haukivuoren seurakunnan arkisto')).toBe('Haukivuori');
    expect(found('Joroisten seurakunnan arkisto')).toBe('Joroinen');
    expect(found('Juvan seurakunnan arkisto')).toBe('Juva - Jockas');
    expect(found('Pieksämäen seurakunnan arkisto')).toBe('Pieksämäki');
  });

  test.each([
    ['Keksitty', 'Keksityn'],
    ['Lappi', 'Lapin'],
    ['Leppävirta', 'Leppävirran'],
    ['Mikkeli', 'Mikkelin'],
    ['Kiuruvesi', 'Kiuruveden'],
    ['Nurmes', 'Nurmeksen'],
    ['Savitaipale', 'Savitaipaleen'],
    ['Suonenjoki', 'Suonenjoen'],
    ['Sääminki', 'Säämingin'],
    ['Virolahti', 'Virolahden']
  ])('knows the genitive of %s', (name, genitive) => {
    const title = `${genitive} seurakunnan arkisto`;
    expect(parishOf({ title, spellings: [] }, [{ id: '1', name }])?.name).toBe(
      name
    );
  });

  test('is not guessed', () => {
    expect(found('Mikkelin maaseurakunnan arkisto')).toBeNull();
    expect(found('Haukiputaan seurakunnan arkisto')).toBeNull();
    expect(found('Kauhajoen seurakunnan arkisto')).toBeNull();
    expect(found(null)).toBeNull();
  });
});

describe('the books of a Volume', () => {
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

  // The ids of the matched books, for each label.
  function matched(labels: string[], books: SshyBook[]) {
    const { matches } = matchBooks(volumesOf(labels), books);
    return labels.map((id) => (matches.get(id) ?? []).map((b) => b.id));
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
      return matchBooks(volumesOf([first, second]), books).parted.map(
        (b) => b.id
      );
    }
    expect(matched([first, second], [one])).toEqual([[], []]);
    expect(parted([one])).toEqual(['1']);
    expect(parted([original, two])).toEqual(['4', '2']);
    // The originals are all the parts, so the films are the same books.
    const other = book('5', 'rippikirja', [1869, 1878], '', 'AP_II');
    expect(parted([original, other, one, two])).toEqual(['4', '5']);
    // The book can be the one with two kinds.
    const both = 'Rippikirja ja lastenkirja (1869-1878)';
    expect(matchBooks(volumesOf([first, both]), [one])).toEqual({
      matches: new Map(),
      parted: []
    });
    // The code of a book tells its part.
    const coded = book('3', 'rippikirja', [1869, 1878], 'I Aa:25');
    expect(matched([first, second], [coded, two])).toEqual([['3'], ['2']]);
    // The book can be the part that Astia has.
    expect(
      matchBooks(volumesOf([first, second], [first]), [one]).parted
    ).toEqual([]);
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
