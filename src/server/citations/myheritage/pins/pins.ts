// The pins of a dataset, and the code that saves them. The pins are the Volume
// facts of the data folder, with the Conversions and Matches of the dataset on
// top.
//
// The citations of a dataset hold its Conversions and Matches (record-links.ts,
// ADR-0013). Resolution (locate.ts) reads each one as a Reference pin for every
// reference that cites its record. On an Image, it is also a Record pin. A
// Record pin extends the Record range of its Volume, for that dataset only. A
// Conversion on an Image of a Volume that the reference links also saves its
// cited page there as a Page pin. Page pins are Volume facts.
//
// A Conversion always wins. A Match never replaces a Conversion, and a
// Conversion replaces a Match. A Discard removes a Box. A removed Match is only
// undone, and the app keeps nothing of it.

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

// The Record pins from the Conversions on Images, by Volume. There is one pin
// for each record.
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

// The Volume facts with the Conversions on top. Each Conversion on an Image
// becomes a Record pin, which extends the Record range of its Volume. The
// reference of each linked citation becomes a Reference pin.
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

// A saved Match. The Box is in pixels of the full-size Image.
interface PixelMatch {
  volumeId: string;
  volume: string;
  image: number;
  box: Box;
}

// Opens the pins of a dataset: the Volume facts of the data folder, and the
// Conversions of the dataset.
export function openPins(facts: VolumeFacts, links: RecordLinks) {
  // The stamp changes when the local file or the Conversions change.
  async function stamp() {
    return `${await facts.stamp()}/${links.stamp()}`;
  }
  // The last snapshot. The module reads it again only after the stamp changes.
  let last: { stamp: string; pins: Promise<Pins> } | null = null;

  return {
    // The data that resolution reads: the Volume facts with the Conversions on
    // top. The callers share it, so no caller can change it.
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
        // The module does not keep a failure.
        entry.pins.catch(() => {
          if (last === entry) last = null;
        });
      }
      return await last.pins;
    },

    stamp,

    // The Conversions of the dataset in the form of their pins. A reference
    // with a Record number gives a Record pin. A reference with no Record
    // number gives a Reference pin.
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

    // Saves a Conversion: the entry of the record of the reference is at the
    // Box on the Image. `volume` is the label of the Volume. `linked` is true
    // when the reference links that Volume by its cited Book. A cited page in a
    // Volume that the reference already links also becomes a Page pin. That pin
    // also moves the other references of the Volume near it. The result tells
    // what the function did.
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

    // Saves a Match that the vision model confirmed. A Match never replaces a
    // Conversion.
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

    // Removes the Box that the Link of the reference shows at `at`. The Box is
    // from a Conversion or a Match. Page pins and Record ranges stay, because
    // they are facts about the Volume. A removed Match is only undone. The
    // result tells what the function did, or is null when there was no Box at
    // `at`.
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
