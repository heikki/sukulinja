// A Conversion or Match in GEDCOM 7 (ADR-0013), written by the export and
// read back by the import. A link to an Image is an OBJE under the
// citation, pointing at an OBJE record per Image whose FILE is the Image's
// JPEG in Astia, titled with its Volume and Image number; the Box is the
// link's CROP. A Match nobody has checked is a NOTE, and so is a link with
// no file to point at (only a Volume, or an Image whose file id wasn't
// known).

import { ASTIA_PUBLISHER, viewerUrl } from '../citations';
import type { Annotation, CitationLink } from '../citations';
import { line, pointer } from './writer';
import type { OutLine } from './writer';

const ASTIA_FILE =
  /^https:\/\/astia\.narc\.fi\/uusiastia\/ws\/getFile\.php\?fileId=(?<fileId>[^&]+)&aineistoId=(?<volumeId>[^&]+)$/u;
const IMAGE_TITLE = /^(?<volume>.*), Image (?<image>\d+)$/su;
export const UNCHECKED = 'Found by the vision model, not checked by hand';
const NO_FILE =
  /^Astia Volume (?<volumeId>\S+?)(?:, Image (?<image>\d+))?: (?<volume>.*)$/su;

function astiaFile(volumeId: string, fileId: string) {
  return `https://astia.narc.fi/uusiastia/ws/getFile.php?fileId=${fileId}&aineistoId=${volumeId}`;
}

function imageTitle(volume: string, image: number) {
  return `${volume}, Image ${image}`;
}

// The NOTE for a link no FILE points at.
function noFileNote(volumeId: string, volume: string, image: number | null) {
  const at = image === null ? '' : `, Image ${image}`;
  return `Astia Volume ${volumeId}${at}: ${volume}`;
}

// What an OBJE record's FILE and its TITL say of an Astia Image, or null
// for any other file.
export function astiaImageOf(file: string, title: string | null) {
  const f = ASTIA_FILE.exec(file)?.groups;
  const t = title === null ? undefined : IMAGE_TITLE.exec(title)?.groups;
  if (f === undefined || t === undefined) return null;
  return {
    volumeId: f.volumeId!,
    fileId: f.fileId!,
    volume: t.volume!,
    image: Number(t.image)
  };
}

export function noFileLinkOf(note: string) {
  const g = NO_FILE.exec(note)?.groups;
  if (g === undefined) return null;
  return {
    volumeId: g.volumeId!,
    volume: g.volume!,
    image: g.image === undefined ? null : Number(g.image)
  };
}

// The Image's address a Citation of it cites, when its page ends with it:
// the page a GEDZIP's PAGE text gives back (ADR-0019).
function imageAddress(link: CitationLink | null) {
  if (link?.image === undefined || link.fileId === undefined) return null;
  return viewerUrl(link.volumeId, link.fileId);
}

// A citation's page as read: the Image's address where its PAGE is the
// text `citationPage` writes, else the PAGE as it is.
export function pageOf(page: string | null, link: CitationLink | null) {
  const address = imageAddress(link);
  return address !== null && page?.endsWith(` ${address}`) === true
    ? address
    : page;
}

// A citation's PAGE: for a Citation of an Image in its Volume's source,
// as an archive's book is cited (ADR-0019), "<archive>, <Volume>, s.
// <book page>. Kansallisarkisto, Astia, kuva <Image>. <address>", the book
// page where its Entry knows it (ADR-0039); else its page.
export function citationPage(
  page: string | null,
  link: CitationLink | null,
  source: { title: string | null; publisher: string | null } | undefined,
  bookPage: number | null = null
) {
  const address = imageAddress(link);
  if (address === null || page !== address) return page;
  if (source?.publisher !== ASTIA_PUBLISHER || source.title === null) {
    return page;
  }
  const where = bookPage === null ? '' : `, s. ${bookPage}`;
  return `${source.title}${where}. ${ASTIA_PUBLISHER}, kuva ${link!.image}. ${address}`;
}

// The book page a PAGE text `citationPage` wrote names, else null.
export function bookPageOf(page: string | null, link: CitationLink | null) {
  const address = imageAddress(link);
  if (address === null || page?.endsWith(` ${address}`) !== true) return null;
  const found = /, s\. (?<n>\d+)\. (?<publisher>.+), kuva \d+\. \S+$/u.exec(
    page
  );
  if (found?.groups?.publisher !== ASTIA_PUBLISHER) return null;
  return Number(found.groups.n);
}

// ---------------------------------------------------------------- writing

function cropOf({ box }: CitationLink) {
  if (box === undefined) return [];
  return [
    line('CROP', null, [
      line('TOP', String(box.top)),
      line('LEFT', String(box.left)),
      line('HEIGHT', String(box.height)),
      line('WIDTH', String(box.width))
    ])
  ];
}

// The citations' links, and the OBJE records of the Images they point at:
// one per Image, named apart from `taken`.
export function astiaLinkExport(taken: Set<string>) {
  const records: OutLine[] = [];
  const byFile = new Map<string, string>();
  let counter = 0;

  function newXref() {
    for (;;) {
      counter += 1;
      const xref = `@A${counter}@`;
      if (!taken.has(xref)) return xref;
    }
  }

  function recordOf(volumeId: string, fileId: string, title: string) {
    const file = astiaFile(volumeId, fileId);
    const known = byFile.get(file);
    if (known !== undefined) return known;
    const xref = newXref();
    byFile.set(file, xref);
    records.push({
      tag: 'OBJE',
      xref,
      children: [
        line('FILE', file, [line('FORM', 'image/jpeg'), line('TITL', title)])
      ]
    });
    return xref;
  }

  // The link's OBJE, or the NOTE naming it when it has no file.
  function linkLines(link: CitationLink | null) {
    if (link === null) return { objects: [], notes: [] };
    const { volumeId, volume, image, fileId } = link;
    if (image === undefined || fileId === undefined) {
      const note = noFileNote(volumeId, volume, image ?? null);
      return { objects: [], notes: [line('NOTE', note)] };
    }
    const record = recordOf(volumeId, fileId, imageTitle(volume, image));
    return { objects: [pointer('OBJE', record, cropOf(link))], notes: [] };
  }

  // The citation's OBJE for its link, and the notes saying what else its
  // Annotation holds.
  function linesOf({ link }: Annotation) {
    const linked = linkLines(link);
    const notes = [
      ...linked.notes,
      ...(link?.by === 'vision' ? [line('NOTE', UNCHECKED)] : [])
    ];
    return { objects: linked.objects, notes };
  }

  return { linesOf, records };
}
