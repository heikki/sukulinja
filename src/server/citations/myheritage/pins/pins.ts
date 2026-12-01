// A dataset's pins: the data folder's Volume facts, with the dataset's
// Conversions and Matches read over them, and the saving of them.
//
// A dataset's Conversions and Matches are in its citations (record-links.ts,
// ADR-0013). Resolution (locate.ts) reads each as a Reference pin of every
// reference citing its record, and, on an Image, as a Record pin, which
// extends its Volume's Record range for that dataset only. A Conversion on an
// Image of a Volume the reference links also saves its cited page there
// as a Page pin, one of the Volume facts.
//
// A Conversion always wins: a Match never replaces one, and a Conversion
// replaces a Match. A Discard takes a Box back; a Match taken back is only
// undone, and nothing of it is kept.

import type { Box } from '@/common/types';

import type { CitationLink } from '../../annotations';
import type {
  BoxAt,
  ConversionDone,
  ConversionTarget,
  DiscardDone
} from '../../references';
import { fileOf, isHand, leavesOut } from '../../volume-facts';
import type {
  LocalPins,
  Pins,
  RecordPin,
  ReferencePin,
  VolumeFacts,
  VolumePins
} from '../../volume-facts';
import { recordKey } from '../record';
import type { ChurchBookRef } from '../record';
import { contains, extendedRange } from './ranges';
import type { RecordLinks } from './record-links';

// ---------------------------------------------------------------- Conversions as pins

function pinFields(link: CitationLink) {
  const { image, box, fileId, by } = link;
  return {
    ...(image === undefined ? {} : { image }),
    by,
    ...(box === undefined ? {} : { box }),
    ...(fileId === undefined ? {} : { fileId })
  };
}

function referencePinOf(link: CitationLink): ReferencePin {
  return { volumeId: link.volumeId, volume: link.volume, ...pinFields(link) };
}

// The Record pins the Conversions on Images give, by Volume: one per record.
function recordPinsOf(linked: ReturnType<RecordLinks['linked']>) {
  const seen = new Set<number>();
  const out: Array<{ volumeId: string; title: string; pin: RecordPin }> = [];
  for (const { recordId, link } of linked) {
    if (recordId === null || link.image === undefined || seen.has(recordId)) {
      continue;
    }
    seen.add(recordId);
    const { image, ...rest } = pinFields(link);
    out.push({
      volumeId: link.volumeId,
      title: link.volume,
      pin: { record: recordId, image: image!, ...rest }
    });
  }
  return out;
}

// The Volumes' facts with the Conversions read over them: each one on an
// Image a Record pin extending its Volume's Record range, and every linked
// citation's reference a Reference pin.
function withRecordLinks(volumes: Pins['volumes'], links: RecordLinks): Pins {
  const linked = links.linked();
  const out = { ...volumes };
  for (const { volumeId, title, pin } of recordPinsOf(linked)) {
    const volume: VolumePins = { ...(out[volumeId] ?? { title, pages: [] }) };
    volume.records = [...(volume.records ?? []), pin];
    out[volumeId] = volume;
    const range = extendedRange(out, volumeId, pin.record);
    if (range !== null) {
      volume.ranges = [
        ...(volume.ranges ?? []).filter((r) => !contains(range, r)),
        range
      ];
    }
  }
  const references: Pins['references'] = {};
  for (const { url, link } of linked) {
    references[url] ??= referencePinOf(link);
  }
  return { volumes: out, references };
}

// ---------------------------------------------------------------- the module

export type { BoxAt, DiscardDone, ConversionDone, ConversionTarget };

// A Match as saved: its Box in pixels of the full-size Image.
interface PixelMatch {
  volumeId: string;
  volume: string;
  image: number;
  box: Box;
}

// A dataset's pins: the data folder's facts about Volumes, and the
// dataset's Conversions.
export function openPins(facts: VolumeFacts, links: RecordLinks) {
  // Changes whenever the local file or the Conversions do.
  async function stamp() {
    return `${await facts.stamp()}/${links.stamp()}`;
  }
  // The last snapshot, read again only once the stamp has changed.
  let last: { stamp: string; pins: Promise<Pins> } | null = null;

  return {
    // What resolution reads: the facts about Volumes with the Conversions read
    // over them. Callers share it, so none may change it.
    async snapshot(): Promise<Pins> {
      const now = await stamp();
      if (last?.stamp !== now) {
        const entry = {
          stamp: now,
          pins: facts
            .volumes()
            .then((volumes) => withRecordLinks(volumes, links))
        };
        last = entry;
        // A failure isn't kept.
        entry.pins.catch(() => {
          if (last === entry) last = null;
        });
      }
      return await last.pins;
    },

    stamp,

    // The dataset's Conversions as the pins they are kept as: Record pins,
    // Reference pins for references with no Record number.
    linkedPins(): LocalPins {
      const linked = links.linked();
      const volumes: Pins['volumes'] = {};
      for (const { volumeId, title, pin } of recordPinsOf(linked)) {
        const volume = volumes[volumeId] ?? { title, pages: [] };
        volumes[volumeId] = {
          ...volume,
          records: [...(volume.records ?? []), pin]
        };
      }
      const references = Object.fromEntries(
        linked
          .filter((m) => m.recordId === null)
          .map((m) => [m.url, referencePinOf(m.link)])
      );
      return { volumes, references };
    },

    // A Conversion: the reference's record's entry is at the Box on the Image.
    // `volume` is the Volume's label; `linked`, whether the reference links
    // that Volume by the Book it cites. A cited page found in a Volume the
    // reference already links is also a Page pin, which moves the Volume's
    // other references near it too. Says what it did.
    async recordConversion(
      ref: ChurchBookRef,
      target: ConversionTarget,
      where: { volume: string; linked: boolean }
    ): Promise<ConversionDone> {
      const key = recordKey(ref);
      const { volumeId, image, box } = target;
      const { volume, linked } = where;
      const before = links.linkOf(key);
      const citations = links.countOf(key);
      const confirmed =
        before !== null &&
        !isHand(before) &&
        before.volumeId === volumeId &&
        before.image === image;
      const filming = await facts.filmingOf(volumeId);
      const pagePinned = ref.page !== null && linked;
      if (pagePinned) {
        await facts.savePagePin(
          filming,
          { page: ref.page!, kind: ref.kind },
          { volume, image, by: 'hand' }
        );
      }
      links.change(() => {
        links.write(key, {
          volumeId,
          volume,
          image,
          ...fileOf(filming, image),
          box,
          by: 'hand'
        });
      });
      return {
        volume,
        confirmed,
        citations,
        pagePin: pagePinned ? ref.page : null
      };
    },

    // A match the vision model confirmed. A Conversion is never replaced.
    async recordMatch(ref: ChurchBookRef, match: PixelMatch) {
      const key = recordKey(ref);
      const { volumeId, volume, image, box } = match;
      const filming = await facts.filmingOf(volumeId);
      links.change(() => {
        const known = links.linkOf(key);
        const weighed = known !== null && !leavesOut(filming, known);
        if (!(weighed && isHand(known))) {
          links.write(key, {
            volumeId,
            volume,
            image,
            ...fileOf(filming, image),
            box,
            by: 'vision'
          });
        }
      });
    },

    // Takes back the Box the reference's Link shows at `at`, a Conversion's or
    // a Match's. Page pins and Record ranges stay, as facts about the Volume. A
    // Match taken back is only undone. What it did, or null when there was no
    // Box there to take back.
    async recordDiscard(
      ref: ChurchBookRef,
      at: BoxAt
    ): Promise<DiscardDone | null> {
      const key = recordKey(ref);
      return await Promise.resolve(
        links.change(() => {
          const link = links.linkOf(key);
          if (
            link?.volumeId !== at.volumeId ||
            link.image !== at.image ||
            link.box === undefined
          ) {
            return null;
          }
          links.write(key, null);
          return { volume: link.volume, match: !isHand(link) };
        })
      );
    }
  };
}

export type PinStore = ReturnType<typeof openPins>;
