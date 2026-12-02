// Test support: the parish archive of Juva in its own Astia. Thus tests resolve
// citations without network requests. It has two rippikirja Volumes and one
// baptism Volume, with 20 Images each.

import { memoryAstia } from './memory-astia';
import type { MemoryArchive, MemoryOptions } from './memory-astia';
import { STARTING_PARISHES } from './parishes';

export const JUVA = '1212295491';
export const VOLUMES = {
  'juva-1': 'I Aa:1 Pää- ja rippikirjat (1790-1796)',
  'juva-2': 'I Aa:2 Pää- ja rippikirjat (1797-1803)',
  'juva-3': 'I C:1 Syntyneiden ja kastettujen luettelot (1790-1810)'
};
export const IMAGES = 20;

// The Juva archive holds the Volumes, with the title `title` if given. The
// archive of every other starting parish is also there, with no Volumes. The
// `more` archives are also there, by their ids.
export function juvaAstia(
  title?: string,
  volumes: Record<string, string> = VOLUMES,
  options: MemoryOptions = {},
  more: Record<string, MemoryArchive> = {}
) {
  const others = STARTING_PARISHES.map(
    (p) => [p.archiveId, { volumes: [] }] as const
  );
  return memoryAstia(
    {
      ...Object.fromEntries(others),
      [JUVA]: {
        ...(title === undefined ? {} : { title }),
        volumes: Object.entries(volumes).map(([id, label]) => ({
          id,
          label,
          images: IMAGES
        }))
      },
      ...more
    },
    options
  );
}

// A rippikirja citation in the MyHeritage shape, of an invented person.
export function rippiCitation(
  record: number,
  years: string,
  page: number | null,
  name = 'Matti Esimerkki'
) {
  return {
    page: `https://www.myheritage.fi/research/collection-10509/x?itemId=${record}&action=showRecord`,
    text: [
      name,
      `Kirja:Rippikirja, ${years}`,
      `Hallintoalue:Juva${page === null ? '' : `Sivu:${page}`}`
    ].join('\n')
  };
}

// A baptism index citation of an invented person.
export function baptismCitation(item: number, date: string, name: string) {
  return {
    page: `https://www.myheritage.fi/research/collection-30233/x?itemId=${item}`,
    text: `${name}\nRistiäiset: ${date} - Juva, Mikkeli, Finland`
  };
}
