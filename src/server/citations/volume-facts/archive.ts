// Keeps the facts of a Volume, its page numbers and their marks, also in the
// Offload folder beside its Images. Thus the folder holds each Volume whole.
// The module writes the facts there when they change. At a sync, it keeps the
// later copy of each Volume whole. It takes the copy of the folder instead of
// the local copy when the folder copy is later, for example from another
// computer. It never merges two copies.
//
// Each copy has a stamp. It also tells the archive of the Volume, its location
// in Astia and the Image of each file, for a person that reads the folder. The
// module leaves those parts out when it reads a copy back.

import { archiveAmong } from '../astia/archives';
import { viewerUrl } from '../astia/astia';
import type { Astia } from '../astia/astia';
import type { FolderFacts } from '../storage';
import { isLater, sameFacts } from './stamps';
import type { Pins } from './types';

type Volume = Pins['volumes'][string];

// The data about the Volume in a copy, for a person that reads it.
interface About {
  archive?: string;
  astia?: string;
  // The Astia file ids of its Images, in order. These are the names of its
  // Images in the folder, Image 1 first.
  images?: string[];
}

interface Facts {
  volumeFacts: () => Promise<Pins>;
  adoptVolumeFacts: (volumes: Pins['volumes']) => Promise<void>;
  // Gives the known data about the Volume for its copy. Without this function,
  // the copy has no such data.
  about?: (volumeId: string) => Promise<About>;
}

// A copy that the module read back: its facts and its data about the Volume.
interface Archived {
  facts?: Volume;
  about: About;
}

function parsed(text: string | null): Archived {
  if (text === null) return { about: {} };
  try {
    const { archive, astia, images, ...facts } = JSON.parse(text) as Volume &
      About;
    return {
      facts,
      about: {
        ...(archive === undefined ? {} : { archive }),
        ...(astia === undefined ? {} : { astia }),
        ...(images === undefined ? {} : { images })
      }
    };
  } catch {
    // A copy that is incomplete or edited by hand gets a new write.
    return { about: {} };
  }
}

// The known data about the Volume: its archive among the parishes of the
// install, its first Image in the Astia viewer, and the file ids of its Images.
// A crawled archive and a kept list of Images cost no request.
export async function describeVolume(
  astia: Astia,
  parishes: () => string[],
  volumeId: string
): Promise<About> {
  const [archiveId, files] = await Promise.all([
    archiveAmong(astia, volumeId, parishes()).catch(() => null),
    astia.cachedImages(volumeId)
  ]);
  const archive =
    archiveId === null
      ? null
      : await astia.archiveTitle(archiveId).catch(() => null);
  const first = files?.[0];
  return {
    ...(archive === null ? {} : { archive }),
    ...(first === undefined
      ? {}
      : { astia: viewerUrl(volumeId, first), images: files! })
  };
}

export function factsArchive(folder: FolderFacts, facts: Facts) {
  // The Volumes with a copy that got its data in this run. The module asks one
  // time about a Volume with no data.
  const told = new Set<string>();

  // The copy as written: the data about the Volume, then the facts of the
  // Volume with a stamp.
  function copyOf(volume: Volume, about: About) {
    const { images, ...said } = about;
    return JSON.stringify(
      {
        title: volume.title,
        ...said,
        ...volume,
        // A Volume with no change here gets a stamp when it is written.
        saved: volume.saved ?? new Date().toISOString(),
        images
      },
      null,
      2
    );
  }

  // True when the copy in the folder needs a new write. It does not when it is
  // later, or when it is the same and has all the data.
  function stale(id: string, volume: Volume, archived: Archived) {
    const { facts: was, about } = archived;
    if (was !== undefined && isLater(was, volume)) return false;
    if (!sameFacts(volume, was) || was?.saved !== volume.saved) return true;
    const whole = about.archive !== undefined && about.images !== undefined;
    return !whole && !told.has(id) && facts.about !== undefined;
  }

  // Writes the facts of each Volume into the folder, unless the folder has the
  // same facts or later facts.
  async function keep(local: Pins) {
    await Promise.all(
      Object.entries(local.volumes).map(async ([id, volume]) => {
        const archived = parsed(await folder.facts(id));
        if (!stale(id, volume, archived)) return;
        told.add(id);
        const about = {
          ...archived.about,
          ...(await facts.about?.(id).catch(() => ({})))
        };
        await folder.keepFacts(id, copyOf(volume, about));
      })
    );
  }

  // The keeps run one after the other. Thus the copy of an earlier save never
  // writes over the copy of a later save.
  let last: Promise<void> = Promise.resolve();
  function queued(local: Pins) {
    last = last
      .catch(() => undefined)
      .then(async () => {
        await keep(local);
      });
    return last;
  }

  return {
    keep: queued,

    // Takes the later copies from the folder, then writes out every Volume.
    async sync() {
      const local = await facts.volumeFacts();
      const later: Pins['volumes'] = {};
      for (const id of await folder.volumes()) {
        // eslint-disable-next-line no-await-in-loop -- one small file at a time
        const archived = parsed(await folder.facts(id)).facts;
        if (archived !== undefined && isLater(archived, local.volumes[id])) {
          later[id] = archived;
        }
      }
      await facts.adoptVolumeFacts(later);
      await queued(await facts.volumeFacts());
    }
  };
}
