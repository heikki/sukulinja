// The facts of a Volume, for all datasets of a data folder: its Page pins, the
// mark of its page numbers, and the Record ranges of its film from the
// MyHeritage references (types.ts). The data folder keeps them (store.ts,
// files.ts). When an Offload folder is set, it also keeps them beside the
// Images (archive.ts).
//
// The page numbers come from the count of the Page pins
// (common/page-numbering). A 'checked' or 'none' mark locks them, and nothing
// changes them until a person removes the mark. The module refuses every change
// to the Page pins on a filming that Astia replaced. It also refuses them while
// they are locked. A person can set or remove a mark at any time.

import { bookKind } from '@/common/books';
import {
  LOCKED,
  numberingOf,
  pageNumbering,
  unnumbered
} from '@/common/page-numbering';
import type { ImagePages, PageMark, PageNumbering } from '@/common/types';

import type { Astia } from '../astia/astia';
import { OLD_FILMING, onOldFilming } from '../images';
import type { FolderFacts } from '../storage';
import { describeVolume, factsArchive } from './archive';
import { filmingOf, splitVolume } from './filming';
import type { Filming } from './filming';
import { openStore } from './store';

export { fileOf, filmingOf, leavesOut, split, splitVolume } from './filming';
export { isHand } from './types';
export type { Filming } from './filming';
export type { LocalPins } from './files';
export type {
  PagePin,
  Pins,
  RecordPin,
  RecordRange,
  ReferencePin,
  VolumePins
} from './types';

interface Options {
  astia: Astia;
  // The copies of the facts of each Volume in the Offload folder. Without this,
  // only the data folder keeps the facts.
  offload?: FolderFacts;
  // The archives of the parishes of the install. A copy uses them to tell the
  // archive of its Volume.
  parishes?: () => string[];
}

// Opens the Volume facts of the data folder `folder`. The saves use file ids
// from the lists of `astia`. Each save also copies the facts into the Offload
// folder.
export function openVolumeFacts(folder: string, options: Options) {
  const { astia, offload, parishes = () => [] } = options;
  const store = openStore(folder, {
    astia,
    saved: (local) => {
      void archive?.keep(local).catch(() => undefined);
    }
  });
  const archive =
    offload === undefined
      ? null
      : factsArchive(offload, {
          volumeFacts: async () => await store.kept(),
          adoptVolumeFacts: async (volumes) => {
            await store.adopt(volumes);
          },
          about: async (volumeId) =>
            await describeVolume(astia, parishes, volumeId)
        });

  async function kept(volumeId: string) {
    return (await store.volumes())[volumeId];
  }

  // The reason why the page numbers of the Volume cannot change now, or null.
  async function refusal(volumeId: string) {
    if (await onOldFilming(astia, volumeId)) return OLD_FILMING;
    const mark = (await kept(volumeId))?.mark;
    return mark === undefined ? null : LOCKED[mark];
  }

  // Runs a change to the page numbers of the Volume on the current Astia
  // filming, unless the change is refused. The result is the reason for the
  // refusal, or the result of the change.
  async function changing<T>(
    volumeId: string,
    change: (filming: Filming) => Promise<T>
  ): Promise<{ rejected: string } | { done: T }> {
    const refused = await refusal(volumeId);
    if (refused !== null) return { rejected: refused };
    return { done: await change(await filmingOf(astia, volumeId)) };
  }

  return {
    ...store,

    // Takes the later copies from the Offload folder, then writes out every
    // Volume. This runs at the start and when a person sets the folder.
    syncFolder: async () => {
      await archive?.sync();
    },

    // The known state of the page numbers of the Volume.
    async numbering(volumeId: string): Promise<PageNumbering> {
      const volume = await kept(volumeId);
      return numberingOf(volume?.mark, (volume?.pages.length ?? 0) > 0);
    },

    // The pages on each Image of the Volume, as the estimates count them from
    // the Page pins. Without pins, the count uses the usual numbering of the
    // Book. A Volume with the mark 'none' has no pages. `label` is the label of
    // the Volume.
    async pagesOn(volumeId: string, label: string): Promise<ImagePages[]> {
      const filming = await filmingOf(astia, volumeId);
      const volumes = await store.volumes();
      if (volumes[volumeId]?.mark === 'none') {
        return unnumbered(filming.files.length);
      }
      const own = splitVolume(filming, { volumes, references: {} }).current;
      return pageNumbering(
        own.pages,
        filming.files.length,
        bookKind(label)
      ).pages();
    },

    // Marks the page numbers of the Volume as checked or none, which locks
    // them. Null removes the mark.
    mark: async (volumeId: string, as: PageMark | null) => {
      await store.markPages(volumeId, as);
    },

    // Reads the page numbers of the Volume with `survey` (ADR-0032). `volume`
    // is the label of the Volume. The survey gets the number of Images. The
    // function saves the readings as Page pins. With `replace`, they replace
    // the vision pins of the Volume. The result is the survey with the number
    // of new pins, or the reason why the survey cannot run.
    async survey<
      S extends { readings: Array<{ image: number; pages: number[] }> }
    >(
      volumeId: string,
      volume: string,
      survey: (images: number) => Promise<S>,
      { replace = false }: { replace?: boolean } = {}
    ): Promise<{ rejected: string } | (S & { pinned: number })> {
      const made = await changing(volumeId, async (filming) => {
        if (filming.files.length === 0) return null;
        const surveyed = await survey(filming.files.length);
        await store.savePageReadings(filming, volume, surveyed.readings, {
          replace
        });
        return { ...surveyed, pinned: surveyed.readings.length };
      });
      if ('rejected' in made) return made;
      return made.done ?? { rejected: 'The volume has no images.' };
    },

    // Sets the pages of the Image by hand (ADR-0032). Null removes the pins
    // there. The result is the reason for a refusal, or null.
    async setImagePage(
      at: { volumeId: string; volume: string; image: number },
      pages: number[] | null
    ): Promise<{ rejected: string } | null> {
      const { volumeId, volume, image } = at;
      const set = await changing(volumeId, async (filming) => {
        if (image < 1 || image > filming.files.length) return false;
        await store.setImagePage(filming, volume, image, pages);
        return true;
      });
      if ('rejected' in set) return set;
      return set.done ? null : { rejected: 'The volume has no such image.' };
    },

    // Removes the Page pins of the Volume (ADR-0032). The result is the reason
    // for a refusal, or null.
    async clearPages(volumeId: string): Promise<{ rejected: string } | null> {
      const cleared = await changing(volumeId, async (filming) => {
        await store.clearPages(filming);
      });
      return 'rejected' in cleared ? cleared : null;
    }
  };
}

export type VolumeFacts = ReturnType<typeof openVolumeFacts>;
