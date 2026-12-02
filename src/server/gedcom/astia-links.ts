// A Conversion or a Match in GEDCOM 7 (ADR-0013). The export writes it, and the
// import reads it back. A link to an Image is an OBJE under the citation. It
// points to an OBJE record for each Image. The FILE of that record is the Astia
// JPEG of the Image, and its title has the Volume and Image number. The Box is
// the CROP of the link. A Match that no one checked is a NOTE. A link with no
// file is also a NOTE: a link to only a Volume, or to an Image with an unknown
// file id.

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

// The NOTE for a link with no FILE.
function noFileNote(volumeId: string, volume: string, image: number | null) {
  const at = image === null ? '' : `, Image ${image}`;
  return `Astia Volume ${volumeId}${at}: ${volume}`;
}

// The Astia Image from the FILE and TITL of an OBJE record. The result is null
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

// The address of the Image that a Citation cites, when its page ends with that
// address. This is the page from the PAGE text of a GEDZIP (ADR-0019).
function imageAddress(link: CitationLink | null) {
  if (link?.image === undefined || link.fileId === undefined) return null;
  return viewerUrl(link.volumeId, link.fileId);
}

// The page of a citation as read. When its PAGE is the text from
// `citationPage`, the page is the address of the Image. Else it is the PAGE as
// it is.
export function pageOf(page: string | null, link: CitationLink | null) {
  const address = imageAddress(link);
  return address !== null && page?.endsWith(` ${address}`) === true
    ? address
    : page;
}

// The PAGE of a citation. A Citation of an Image in the source of its Volume
// gets the form of a cited book of an archive (ADR-0019): "<archive>, <Volume>,
// s. <book page>. Kansallisarkisto, Astia, kuva <Image>. <address>". The book
// page is there when its Entry knows it (ADR-0039). Any other citation gets its
// page.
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

// The book page in a PAGE text from `citationPage`, else null.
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

// The links of the citations, and the OBJE records of their Images. There is
// one record for each Image, with an xref that is not in `taken`.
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

  // The OBJE of the link, or the NOTE that names it when it has no file.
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

  // The OBJE of the citation for its link, and the notes for the other data of
  // its Annotation.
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
