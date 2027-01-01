import { expect, test } from 'bun:test';

import { volumeOf } from '@/server/books/astia/astia';

import type { SshyBook } from './pages';
import { unlistedBooks } from './unlisted';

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
