// Astia for the e2e tests. So they run where astia.narc.fi is not available,
// and never depend on it. It has the parish archive of Juva as in the unit
// tests, under ids that the routes of the app accept. Its pages are a picture
// of an invented church book page. It also has the archive of an invented
// parish, for a search.

import { resolve } from 'node:path';

import { juvaAstia, VOLUMES } from '@/server/citations/testing';

export const BAPTISMS = '1000003';

// The invented parish that no dataset cites. A search in Astia finds it by its
// name.
const KEKSITTY = {
  title: 'Keksityn seurakunnan arkisto',
  volumes: [
    { id: '2000001', label: 'I Aa:1 Rippikirja (1800-1810)', images: 5 }
  ]
};

export async function fixtureAstia() {
  const image = await Bun.file(
    resolve(import.meta.dir, 'fixtures/church-book-page.jpg')
  ).bytes();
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
