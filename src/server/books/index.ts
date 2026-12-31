// The entry point of the Books context for the rest of the app: the church
// books, their Volumes in Astia, and their Images on this computer. No file
// outside this folder imports another file in it. Tests use testing.ts.

export { archiveAmong } from './astia/archives';
export {
  addressOf,
  AstiaError,
  NoImageError,
  openAstia,
  sameIds,
  viewerUrls,
  volumeYears
} from './astia/astia';
export type { Astia, ImageRef, Volume } from './astia/astia';
export type { Viewport } from './astia/jpeg';
export { memoryParishes, openParishes } from './astia/parishes';
export type { Parishes } from './astia/parishes';
export { astiaRefused } from './astia/refused';
export { openBookList } from './book-list';
export type { BookList } from './book-list';
export { installBooks, parishBooks, storedNow } from './church-books';
export { citedArchives } from './cited-archives';
export { OFFLOADED, OLD_FILMING, onOldFilming, openImages } from './images';
export type { ImageKept, ImageSizeOf, Images } from './images';
export { openPersonBooks } from './person-books';
export type { PersonLife } from './person-books';
export { sharedOperations } from './shared-operations';
export { openImageSources } from './sshy/image-sources';
export { openLogin } from './sshy/login';
export { sshyOperations } from './sshy/operations';
export { openSshy, SshyError } from './sshy/sshy';
export type { Sshy } from './sshy/sshy';
export { OffloadedError, openStorage } from './storage';
export type { DownloadOptions, StorageImages } from './storage';
export {
  fileOf,
  filmingOf,
  isHand,
  leavesOut,
  openVolumeFacts,
  split,
  splitVolume
} from './volume-facts';
export type {
  Filming,
  LocalPins,
  PagePin,
  Pins,
  RecordPin,
  RecordRange,
  ReferencePin,
  VolumeFacts,
  VolumePins
} from './volume-facts';
export { volumesView } from './volumes-view';
