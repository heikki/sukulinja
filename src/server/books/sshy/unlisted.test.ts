import { expect, test } from 'bun:test';

import { volumeOf } from '@/server/books/astia/astia';

import type { SshyBook } from './pages';
import { astiaHasBook, unlistedBooks } from './unlisted';

function book(
  kind: string,
  [from, to]: [number, number],
  code: string,
  film = 'AP'
): SshyBook {
  return { id: '1', images: 10, kind, years: { from, to }, film, code };
}

function labels(listed: string[], books: SshyBook[], taken: SshyBook[] = []) {
  const volumes = listed.map((label) =>
    volumeOf({ id: label, level: 'file', label, digitized: false })
  );
  return unlistedBooks(volumes, books, new Set(taken)).map(
    ({ volume }) => volume.label
  );
}

test('a book with a code that Astia does not list is a Volume', () => {
  const books = [
    book('rippikirja', [1900, 1909], 'I Aa:37'),
    book('rippikirja', [1910, 1919], 'I Aa:38'),
    book('syntyneet', [1905, 1905], 'IC:11')
  ];
  expect(
    labels(['I Aa:37 Rippikirjat (1900-1909)', 'I C:10 (1885-1899)'], books)
  ).toEqual(['I Aa:38 Rippikirja (1910-1919)', 'I C:11 Syntyneet (1905-1905)']);
});

test('a book that can be a Volume of Astia is left out', () => {
  const births = book('syntyneet', [1880, 1889], 'I C:4');
  expect(labels([], [births])).toHaveLength(1);
  expect(labels([], [births], [births])).toEqual([]);
  // No code in Astia, but the same kind and the same time.
  expect(labels(['Syntyneiden luettelot (1885-1899)'], [births])).toEqual([]);
  expect(labels(['Syntyneiden luettelot (1890-1899)'], [births])).toHaveLength(
    1
  );
});

test('a book without one code, and a kind that the app does not show, are left out', () => {
  expect(
    labels(
      [],
      [
        book('rippikirja', [1910, 1919], ''),
        book('rippikirja', [1910, 1919], 'I Aa:38-39'),
        book('kuolleet', [1910, 1919], 'I F:9'),
        book('vihityt', [1910, 1919], 'I Eb:4', 'MKO1'),
        book('vihityt', [1910, 1919], 'I Eb:4')
      ]
    )
  ).toEqual(['I Eb:4 Vihityt (1910-1919)']);
});

test('a film of a photographed original is left out, also when its years differ by one', () => {
  const original = book('rippikirja', [1900, 1909], 'I Aa:30', 'AP_I');
  const film = book('rippikirja', [1900, 1910], 'I Aa:30', 'MKO374-394');
  const other = book('rippikirja', [1900, 1910], 'I Aa:31', 'MKO395-409');
  expect(labels([], [original, film, other])).toEqual([
    'I Aa:30 Rippikirja (1900-1909)',
    'I Aa:31 Rippikirja (1900-1910)'
  ]);
});

test('the same code for a much older Volume is another book', () => {
  const parts = ['I Aa:19-I', 'I Aa:19-II'].map((code) =>
    book('rippikirja', [1911, 1920], code)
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
