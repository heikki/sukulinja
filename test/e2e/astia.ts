// Astia for the e2e tests. So they run where astia.narc.fi is not available,
// and never depend on it. It has the parish archive of Juva as in the unit
// tests, under ids that the routes of the app accept. Its pages are a picture
// of an invented church book page. It also has the archive of an invented
// parish, for a search.

import { resolve } from 'node:path';

import { juvaAstia, memorySshy, VOLUMES } from '@/server/books/testing';

const BAPTISMS = '1000003';

// The invented parish that no dataset cites. A search in Astia finds it by its
// name.
const KEKSITTY = {
  title: 'Keksityn seurakunnan arkisto',
  volumes: [
    { id: '2000001', label: 'I Aa:1 Rippikirja (1800-1810)', images: 5 },
    // SSHY has it.
    {
      id: '2000002',
      label: 'I Ab:7 Lastenkirjat (1890-1899)',
      images: 0,
      digitized: false
    }
  ]
};

async function pageImage() {
  return await Bun.file(
    resolve(import.meta.dir, 'fixtures/church-book-page.jpg')
  ).bytes();
}

// The invented parish at SSHY.
export async function fixtureSshy() {
  return memorySshy(
    {
      Keksitty: [
        {
          id: '100',
          kind: 'lastenkirja',
          years: { from: 1890, to: 1899 },
          film: 'MKO35-40',
          code: 'I Ab:7',
          pages: Array.from({ length: 6 }, (_, i) => [2 * i + 2, 2 * i + 3])
        },
        // Astia does not list it.
        {
          id: '101',
          kind: 'rippikirja',
          years: { from: 1910, to: 1919 },
          film: 'AP',
          code: 'I Aa:38',
          pages: [[1], [2, 3]]
        }
      ]
    },
    { image: await pageImage() }
  );
}

export async function fixtureAstia() {
  const image = await pageImage();
  return juvaAstia(
    'Juvan seurakunnan arkisto',
    {
      '1000001': VOLUMES['juva-1'],
      '1000002': VOLUMES['juva-2'],
      [BAPTISMS]: VOLUMES['juva-3']
    },
    { image },
    { '2000000': KEKSITTY }
  );
}
