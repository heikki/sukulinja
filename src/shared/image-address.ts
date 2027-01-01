// The address of the page that shows an Image to a person, and the file id in
// that address. Most Images are in Astia. Some are at SSHY, the Finnish society
// for family history, which numbers the Images of each of its books.

const ASTIA_VIEWER = 'https://astia.narc.fi/uusiastia/viewer/';
const SSHY_VIEWER =
  'https://www.sukuhistoria.fi/sshy/sivut/jasenille/paikat.php';

const SSHY_FILE = /^sshy-(?<book>\d+)-(?<image>\d+)$/u;
const SSHY_ADDRESS = /\/paikat\.php\?bid=(?<book>\d+)&pnum=(?<image>\d+)$/u;

// An Image of a book at SSHY. `image` is its number in that book.
export interface SshyImage {
  book: string;
  image: number;
}

export function sshyFileId({ book, image }: SshyImage) {
  return `sshy-${book}-${image}`;
}

function sshyImage(found: RegExpExecArray | null): SshyImage | null {
  const g = found?.groups;
  return g === undefined ? null : { book: g.book!, image: Number(g.image) };
}

// The result is null for the file id of an Image in Astia.
export function sshyImageOf(fileId: string) {
  return sshyImage(SSHY_FILE.exec(fileId));
}

// The id of a Volume that Astia does not list, only SSHY.
const SSHY_VOLUME = /^sshy-(?<book>\d+)$/u;

export function sshyVolumeId(book: string) {
  return `sshy-${book}`;
}

// The book of such a Volume. The result is null for a Volume of Astia.
export function sshyBookOf(volumeId: string) {
  return SSHY_VOLUME.exec(volumeId)?.groups?.book ?? null;
}

export function viewerUrl(volumeId: string, fileId: string) {
  const at = sshyImageOf(fileId);
  return at === null
    ? `${ASTIA_VIEWER}?fileId=${fileId}&aineistoId=${volumeId}`
    : `${SSHY_VIEWER}?bid=${at.book}&pnum=${at.image}`;
}

// The result is null for an address of another form.
export function fileIdOf(url: string) {
  const at = sshyImage(SSHY_ADDRESS.exec(url));
  if (at !== null) return sshyFileId(at);
  return /[?&]fileId=(?<id>[^&]+)/u.exec(url)?.groups?.id ?? null;
}
