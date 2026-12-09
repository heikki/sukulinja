// Reads the title and the description that a picture file holds in itself. An
// add of a picture gives them to the new Photo. Apple Photos writes them when
// its export includes the title and the caption. Other programs, for example
// Lightroom and digiKam, write the same fields.
//
// The title comes from the XMP field dc:title. The description comes from the
// XMP field dc:description. When that field is missing, the description comes
// from the EXIF field ImageDescription of a JPEG file. The Metadata Working
// Group tells programs to keep these two description fields the same.

export interface EmbeddedDetails {
  title: string | null;
  description: string | null;
}

// Cameras write these texts in ImageDescription when the person wrote nothing.
const CAMERA_TEXTS = new Set([
  'olympus digital camera',
  'sony dsc',
  'digital camera',
  'default',
  'image'
]);

const utf8 = new TextDecoder('utf-8');

export function embeddedDetails(bytes: Uint8Array): EmbeddedDetails {
  const xmp = xmpOf(bytes);
  const title = xmp === null ? null : altText(xmp, 'dc:title');
  const description =
    (xmp === null ? null : altText(xmp, 'dc:description')) ??
    cameraFree(imageDescription(bytes));
  return {
    // The title of a Photo is one line.
    title: title === null ? null : title.replaceAll(/\s+/gu, ' '),
    description
  };
}

// The XMP packet is plain XML in the file. JPEG, PNG, WebP and HEIC files keep
// it as it is, so a search of the bytes finds it in each format.
function xmpOf(bytes: Uint8Array): string | null {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = buffer.indexOf('<x:xmpmeta');
  if (start < 0) return null;
  const endTag = '</x:xmpmeta>';
  const end = buffer.indexOf(endTag, start);
  if (end < 0) return null;
  return utf8.decode(bytes.subarray(start, end + endTag.length));
}

// A dc:title or dc:description is a list of texts in different languages. The
// function takes the text for "x-default", else the first text.
function altText(xmp: string, field: string): string | null {
  const body = new RegExp(
    `<${field}\\b[^>]*>(?<body>[\\s\\S]*?)</${field}>`,
    'u'
  ).exec(xmp)?.groups?.body;
  if (body === undefined) return null;
  const items = [
    ...body.matchAll(/<rdf:li\b(?<attrs>[^>]*)>(?<text>[\s\S]*?)<\/rdf:li>/gu)
  ].map((m) => m.groups!);
  const chosen =
    items.find((g) => /xml:lang\s*=\s*["']x-default["']/u.test(g.attrs!)) ??
    items[0];
  return chosen === undefined ? null : clean(unescapeXml(chosen.text!));
}

function unescapeXml(text: string): string {
  return text.replaceAll(
    /&(?<name>#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/giu,
    (_, name: string) => {
      if (name.startsWith('#')) {
        const hex = name[1] === 'x' || name[1] === 'X';
        return String.fromCodePoint(
          Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10)
        );
      }
      const named: Record<string, string> = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'"
      };
      return named[name.toLowerCase()]!;
    }
  );
}

// The result is null for a text with no letters or digits.
function clean(text: string): string | null {
  const trimmed = text.replaceAll('\0', '').trim();
  return /[\p{L}\p{N}]/u.test(trimmed) ? trimmed : null;
}

function cameraFree(text: string | null): string | null {
  return text !== null && CAMERA_TEXTS.has(text.toLowerCase()) ? null : text;
}

const IMAGE_DESCRIPTION = 0x010e;
const ASCII = 2;

// Reads ImageDescription in the first IFD of the EXIF block of a JPEG file.
// The result is null for another format or a damaged file.
function imageDescription(bytes: Uint8Array): string | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    // The picture data starts at SOS, so no EXIF block comes after it.
    if (marker === 0xda) return null;
    const length = view.getUint16(at + 2);
    if (
      marker === 0xe1 &&
      utf8.decode(bytes.subarray(at + 4, at + 10)) === 'Exif\0\0'
    ) {
      try {
        return tiffDescription(view, at + 10, at + 2 + length);
      } catch {
        return null;
      }
    }
    at += 2 + length;
  }
  return null;
}

// `tiff` is where the TIFF header starts. `end` is where the EXIF block ends.
// A read past the end of the file throws a RangeError.
function tiffDescription(view: DataView, tiff: number, end: number) {
  const little = view.getUint16(tiff) === 0x4949;
  function u16(at: number) {
    return view.getUint16(at, little);
  }
  function u32(at: number) {
    return view.getUint32(at, little);
  }
  const ifd = tiff + u32(tiff + 4);
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + 12 * i;
    if (u16(entry) !== IMAGE_DESCRIPTION || u16(entry + 2) !== ASCII) continue;
    const length = u32(entry + 4);
    const start = length <= 4 ? entry + 8 : tiff + u32(entry + 8);
    if (start + length > end) return null;
    // The EXIF standard asks for ASCII, but Apple Photos writes UTF-8.
    const bytes = new Uint8Array(view.buffer, view.byteOffset + start, length);
    return clean(utf8.decode(bytes));
  }
  return null;
}
