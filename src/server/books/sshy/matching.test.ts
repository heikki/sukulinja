import { describe, expect, test } from 'bun:test';

import { booksOfVolume, parishOf } from './matching';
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

  function found(label: string, years: [number, number], books: SshyBook[]) {
    const [from, to] = years;
    return booksOfVolume({ label, years: { from, to } }, books).map(
      (b) => b.id
    );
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
    expect(found(label, [1890, 1899], books)).toEqual(['2']);
    expect(found('Lastenkirjat (1890-1899)', [1890, 1899], books)).toEqual([]);
  });

  test('can be many, in the order of SSHY', () => {
    const books = [
      book('1', 'syntyneet', [1873, 1886], 'I C:4'),
      book('2', 'syntyneet', [1887, 1890], 'I C:4'),
      book('3', 'vihityt', [1873, 1886], 'I C: 4')
    ];
    expect(found('I C:4 Luettelot (1873-1890)', [1873, 1890], books)).toEqual([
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
    expect(
      found('I Aa:8 Rippikirjat (1880-1889)', [1880, 1889], books)
    ).toEqual(['2']);
  });
});
