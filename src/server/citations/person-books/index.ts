// The church books that should hold a person: their Expected entries, each with
// the fitting Volumes of the parishes of the install. The Church books view
// offers these first for the Selected person. A search for an Entry that the
// tree does not have would look here.

import type {
  BookSuggestion,
  CitationRow,
  ExpectedEntry,
  FactRow
} from '@/common/types';

import type { Astia } from '../astia/astia';
import type { Parishes } from '../astia/parishes';
import { expectedEntries } from './expected';
import { archivesFor, fitting } from './fits';
import type { WhereToLook } from './fits';

export { expectedEntries } from './expected';

// The data of a person that finds the books: their Facts, and the parishes that
// their sources cite.
export interface PersonLife {
  facts: FactRow[];
  citations: Array<Pick<CitationRow, 'cited'>>;
}

// Each part of a place ("Laukola, Haukivuori, Suomi") as a possible parish
// spelling. The whole place comes first.
function spellingsOf(place: string) {
  return [place, ...place.split(',').map((p) => p.trim())];
}

export function openPersonBooks({
  astia,
  parishes
}: {
  astia: Astia;
  parishes: Parishes;
}) {
  // The archives that the places name, each one time, in their order.
  function archivesOfPlaces(places: string[]) {
    const found = places
      .flatMap(spellingsOf)
      .map((s) => parishes.archiveOf(s))
      .filter((a) => a !== null);
    return [...new Set(found)];
  }

  // The first spelling of the parish name. The result is null for a parish with
  // no spelling.
  function parishName(archiveId: string) {
    return (
      parishes.all().find((p) => p.archiveId === archiveId)?.spellings[0] ??
      null
    );
  }

  // The parishes of the person, from the places of their Facts and the parishes
  // of their sources. The most named parish comes first.
  function personArchives({ facts, citations }: PersonLife) {
    return parishes.ranked([
      ...facts.flatMap((f) => (f.place === null ? [] : spellingsOf(f.place))),
      ...citations.map((c) => c.cited?.parish ?? null)
    ]);
  }

  async function suggest(
    expected: ExpectedEntry,
    where: WhereToLook
  ): Promise<BookSuggestion> {
    const looked = await Promise.all(
      archivesFor(expected, where).map(async (archive) => {
        const [title, volumes] = await Promise.all([
          astia.archiveTitle(archive.archiveId),
          astia.archiveVolumes(archive.archiveId)
        ]);
        const named = {
          ...archive,
          title: title ?? archive.archiveId,
          parish: parishName(archive.archiveId) ?? title ?? archive.archiveId
        };
        return { named, volumes: fitting(expected, volumes, named) };
      })
    );
    return {
      expected,
      parishes: looked.map(({ named }) => ({
        archiveId: named.archiveId,
        title: named.title,
        parish: named.parish
      })),
      volumes: looked.flatMap((l) => l.volumes)
    };
  }

  return {
    // The Expected entries of the person in the order of their life, each with
    // the Volumes that it fits. The function throws AstiaError when Astia does
    // not answer.
    async booksFor(life: PersonLife): Promise<BookSuggestion[]> {
      const others = personArchives(life);
      return await Promise.all(
        expectedEntries(life.facts).map(
          async (expected) =>
            await suggest(expected, {
              near: archivesOfPlaces(expected.places),
              others
            })
        )
      );
    }
  };
}

export type PersonBooks = ReturnType<typeof openPersonBooks>;
