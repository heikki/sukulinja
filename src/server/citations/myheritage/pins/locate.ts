// Finds the Astia Volume and the Image of a Church-book reference.
//
// Astia knows only the order of the Images. Thus the module changes a cited
// page to an Image with Page pins. A Page pin tells the number on one Image, as
// a Conversion or the vision model read it in the app. The app ships no pins,
// so an estimate starts from the reference only. One number means that the book
// numbers spreads (`pages: [77]`). Two numbers mean that it numbers pages
// (`pages: [40, 41]`). Sometimes the MyHeritage indexer misread the page
// number. Then a Page pin gives the number as cited, and a `note` gives the
// written number. Without pins, the count starts from the first Image of the
// book. A rippikirja has one number on each spread, and a lastenkirja has two.
// A rippikirja page that does not fit at one number on each spread is also
// counted at two.
//
// The years of the book give the Volume of a reference. Then the villages in
// the Astia labels and the page numbers narrow the choice. Some Volumes list
// the Record ranges on their film. The Conversions and Matches extend these
// ranges. MyHeritage numbers the records of each film in one block, in Image
// order, and the blocks do not overlap. Thus a pinned record on a film also
// places every record with a number near it on that film. A Record pin puts its
// record on a known Image. A Reference pin does the same for its reference.

import {
  addressOf,
  filmingOf,
  leavesOut,
  splitVolume,
  SshyError
} from '@/server/books';
import type {
  Astia,
  PagePin,
  Pins,
  RecordPin,
  ReferencePin,
  Volume
} from '@/server/books';
import type { ChurchBookRef } from '@/server/citations/myheritage/record';
import type { BookKind, Years } from '@/server/common/text';
import { pageNumbering } from '@/shared/page-numbering';
import type {
  Box,
  Link,
  LinkResolution,
  LinkTarget,
  Provenance,
  Unlinked
} from '@/shared/types';

// The target is as precise as the pin, with the Box of the entry. The vision
// model only pins an entry. Thus a vision pin without a Box has no target.
function pinnedTarget(pin: {
  image?: number;
  box?: Box;
  by?: Provenance;
}): LinkTarget | null {
  const certainty = pin.by === 'vision' ? 'match' : 'hand';
  if (pin.image !== undefined && pin.box !== undefined) {
    return { precision: 'entry', image: pin.image, box: pin.box, certainty };
  }
  if (certainty !== 'hand') return null;
  return pin.image === undefined
    ? { precision: 'volume', certainty }
    : { precision: 'image', image: pin.image, certainty };
}

// ---------------------------------------------------------------- volumes

function overlap(a: Years, b: Years) {
  return Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from) + 1);
}

function partsOverlap(v: Volume, years: Years) {
  return v.parts.reduce((sum, p) => sum + overlap(p, years), 0);
}

// The order of the candidates: first the exact year range, because MyHeritage
// cites the whole span of a Volume. Then the Volumes with a part that contains
// the cited range. Then the best partial overlap, because MyHeritage and Astia
// sometimes differ by a year. Parts leave out the gaps of a span.
function candidateVolumes(volumes: Volume[], kind: BookKind, years: Years) {
  const sameKind = volumes.filter((v) => v.kind === kind && v.years !== null);
  const exact = sameKind.filter(
    (v) => v.years!.from === years.from && v.years!.to === years.to
  );
  if (exact.length > 0) return exact;
  const containing = sameKind.filter((v) =>
    v.parts.some((p) => p.from <= years.from && p.to >= years.to)
  );
  if (containing.length > 0) return containing;
  const best = Math.max(0, ...sameKind.map((v) => partsOverlap(v, years)));
  return best === 0
    ? []
    : sameKind.filter((v) => partsOverlap(v, years) === best);
}

// The Volume with the film that holds the record, whatever book the reference
// names.
function filmedIn(volumes: Volume[], recordId: number | null, pins: Pins) {
  if (recordId === null) return [];
  return volumes.filter((v) =>
    (pins.volumes[v.id]?.ranges ?? []).some(
      (r) => r.from <= recordId && recordId <= r.to
    )
  );
}

// Old spellings use W for V ("Wehmais", "Wäätämönsalmi"). The key ignores this
// difference.
function placeKey(s: string) {
  return s.toLowerCase().replace(/w/g, 'v').trim();
}

// Reads the village range from a label: "I Aa:21 Pää- ja rippikirjat, I
// Haapakoski - Längelmäki (1859-1868)". Books for the landless ("tilattomat A -
// Ö") have the order of the persons, not of the villages. Thus they have no
// range.
function villageRange(label: string) {
  if (/tilattom/i.test(label)) return null;
  const m =
    /(?<from>[A-ZÅÄÖW][\p{L}]*)\s+-\s+(?<to>[A-ZÅÄÖW][\p{L}]*)[^(]*\(\d{4}/u.exec(
      label
    )?.groups;
  return m === undefined
    ? null
    : { from: placeKey(m.from!), to: placeKey(m.to!) };
}

function inRange(place: string, range: { from: string; to: string }) {
  const key = placeKey(place);
  const head = key.slice(0, range.to.length);
  return (
    key.localeCompare(range.from, 'fi') >= 0 &&
    head.localeCompare(range.to, 'fi') <= 0
  );
}

// Narrows the Volumes that are split by village. First, it keeps the Volumes
// that hold a place name of the reference. Else it keeps the Volumes with a
// range that covers a place name. If no Volume is left, this function cannot
// decide.
function narrowByVillage(volumes: Volume[], places: string[], pins: Pins) {
  if (volumes.length < 2) return volumes;
  const keys = places.map(placeKey);
  const known = volumes.filter((v) =>
    (pins.volumes[v.id]?.villages ?? []).some((name) =>
      keys.includes(placeKey(name))
    )
  );
  if (known.length > 0) return known;
  const matches = volumes.filter((v) => {
    const range = villageRange(v.label);
    return range !== null && places.some((p) => inRange(p, range));
  });
  return matches.length > 0 ? matches : volumes;
}

// ---------------------------------------------------------------- pages

// The range of Images for the record, from the Record pins of the Volume. The
// record is after the pins with lower Record numbers, and before the pins with
// higher numbers. MyHeritage numbers the records of a film in Image order.
function recordBounds(records: RecordPin[], recordId: number | null) {
  if (recordId === null) return { from: 1, to: Infinity };
  const below = records.filter((r) => r.record < recordId);
  const above = records.filter((r) => r.record > recordId);
  return {
    from: Math.max(1, ...below.map((r) => r.image)),
    to: Math.min(Infinity, ...above.map((r) => r.image))
  };
}

// The Image of the cited page, from the numbering of the Volume. The result is
// null after the end of the Volume, or 'overran' when no run of its Page pins
// reaches the page. A Volume can start its numbering again. Then the function
// uses the run that the Record pins give, or else the first run. For a Doubled
// volume, that is the first copy.
function countedImage(
  pins: PagePin[],
  images: number,
  ref: ChurchBookRef,
  records: RecordPin[]
) {
  const placing = pageNumbering(pins, images, ref.kind).place(ref.page!);
  if (placing.from === 'numbering') return placing;
  const reached = placing.places;
  if (reached.length === 0) return 'overran' as const;
  const { from, to } = recordBounds(records, ref.recordId);
  const fits = reached.filter((r) => r.image >= from && r.image <= to);
  const pool = fits.length > 0 ? fits : reached;
  const first = Math.min(...pool.map((r) => r.image));
  return { from: 'pins' as const, image: first };
}

interface Located {
  volume: Volume;
  files: string[];
  target: LinkTarget;
  overran?: boolean;
}

const ESTIMATED_VOLUME: LinkTarget = {
  precision: 'volume',
  certainty: 'estimated'
};

async function locate(
  astia: Astia,
  v: Volume,
  ref: ChurchBookRef,
  pins: Pins
): Promise<Located> {
  const filming = await filmingOf(astia, v.id);
  const { files } = filming;
  const own = splitVolume(filming, pins).current;
  const pin = own.records.find((r) => r.record === ref.recordId);
  const pinned = pin === undefined ? null : pinnedTarget(pin);
  if (pinned !== null) return { volume: v, files, target: pinned };
  // A Volume with no page numbers has no location for a cited page.
  if (ref.page === null || pins.volumes[v.id]?.mark === 'none') {
    return { volume: v, files, target: ESTIMATED_VOLUME };
  }
  const counted = countedImage(own.pages, files.length, ref, own.records);
  if (counted === 'overran') {
    return { volume: v, files, target: ESTIMATED_VOLUME, overran: true };
  }
  const { image, from } = counted;
  if (image === null || image < 1 || image > files.length) {
    return { volume: v, files, target: ESTIMATED_VOLUME };
  }
  return {
    volume: v,
    files,
    target: { precision: 'image', image, certainty: 'estimated', from }
  };
}

// Picks the Volumes to link. A Volume with Page pins that do not reach the
// cited page is not the cited Volume. Split Volumes often continue one page
// sequence (I: 1–600, II: 601–1200). This rule wins over the village guess.
function pickVolumes(located: Located[], places: string[], pins: Pins) {
  const reachable = located.filter((l) => l.overran !== true);
  const pool = reachable.length > 0 ? reachable : located;
  const byVillage = new Set(
    narrowByVillage(
      pool.map((l) => l.volume),
      places,
      pins
    )
  );
  return pool.filter((l) => byVillage.has(l.volume));
}

// A Link opens its Image. A Link with no Image opens the first Image of the
// Volume.
function linkTo(
  volumeId: string,
  volume: string,
  files: string[],
  target: LinkTarget
): Link {
  const image = 'image' in target ? target.image : 1;
  return {
    volumeId,
    volume,
    ...addressOf(volumeId, files[image - 1]!),
    ...target
  };
}

function toLink(l: Located) {
  return linkTo(l.volume.id, l.volume.label, l.files, l.target);
}

// The result is null when the pin is on another filming.
async function referenceLink(
  astia: Astia,
  p: ReferencePin,
  target: LinkTarget
) {
  const filming = await filmingOf(astia, p.volumeId);
  if (leavesOut(filming, p)) return null;
  return linkTo(p.volumeId, p.volume, filming.files, target);
}

async function volumesFor(
  astia: Astia,
  ref: ChurchBookRef,
  archiveId: string,
  pins: Pins
) {
  const volumes = await astia.archiveVolumes(archiveId);
  const filmed = filmedIn(volumes, ref.recordId, pins);
  return filmed.length > 0
    ? filmed
    : candidateVolumes(volumes, ref.kind!, ref.years!);
}

const LOOKED: ReadonlySet<Unlinked> = new Set([
  'no-volume',
  'not-digitized',
  'no-images'
]);

// `archiveId` is null when the archive is not known. Each Link gives the
// archive of its Volume. An Unlinked reference also gives the archive when the
// app searched the books of the parish.
export async function resolveChurchBookRef(
  astia: Astia,
  ref: ChurchBookRef,
  pins: Pins,
  archiveId: string | null
): Promise<LinkResolution> {
  const resolved = await resolveLinks(astia, ref, pins, archiveId);
  if ('unlinked' in resolved && !LOOKED.has(resolved.unlinked)) return resolved;
  const archive =
    archiveId === null ? null : await astia.archiveTitle(archiveId);
  if (archive === null) return resolved;
  if ('unlinked' in resolved) return { ...resolved, archive };
  return { links: resolved.links.map((l) => ({ ...l, archive })) };
}

// The own pin of the reference decides its Link, at any Precision. The result
// is null when the reference has no pin with a target now.
async function pinnedLink(astia: Astia, ref: ChurchBookRef, pins: Pins) {
  const pin = pins.references[ref.url];
  const pinned = pin === undefined ? null : pinnedTarget(pin);
  return pin === undefined || pinned === null
    ? null
    : await referenceLink(astia, pin, pinned);
}

// The result is null for a Volume at SSHY when SSHY does not answer. The other
// Volumes of the reference then still get their Links.
async function locateIfThere(...at: Parameters<typeof locate>) {
  try {
    return await locate(...at);
  } catch (err) {
    if (at[1].sshy !== null && err instanceof SshyError) return null;
    throw err;
  }
}

async function resolveLinks(
  astia: Astia,
  ref: ChurchBookRef,
  pins: Pins,
  archiveId: string | null
): Promise<LinkResolution> {
  const pinned = await pinnedLink(astia, ref, pins);
  if (pinned !== null) return { links: [pinned] };
  if (ref.parish === null || ref.kind === null || ref.years === null) {
    return { unlinked: 'unparsed' };
  }
  if (archiveId === null) return { unlinked: 'no-archive' };
  const candidates = await volumesFor(astia, ref, archiveId, pins);
  if (candidates.length === 0) return { unlinked: 'no-volume' };
  const digitized = candidates.filter((v) => v.digitized);
  if (digitized.length === 0) return { unlinked: 'not-digitized' };
  const answered = await Promise.all(
    digitized.map(async (v) => await locateIfThere(astia, v, ref, pins))
  );
  const located = answered.filter((l) => l !== null);
  if (located.length === 0) return { unlinked: 'not-digitized' };
  const withImages = located.filter((l) => l.files.length > 0);
  if (withImages.length === 0) return { unlinked: 'no-images' };
  return { links: pickVolumes(withImages, ref.places, pins).map(toLink) };
}
