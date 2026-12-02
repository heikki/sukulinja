// The MyHeritage Church-book references. The module reads them from the page
// and the text of a Citation. It resolves them to Astia scans with the pins. It
// saves the location of a reference as a Conversion, a Match or a Discard. The
// rest of the Citations code reaches the references only through this module.
//
// The module stays, because a MyHeritage export stays a way in (ADR-0030). A
// converted reference still converts (ADR-0016). The module reads and saves
// Page pins in the Volume facts, which all Volumes share (volume-facts/).

export { routeRescan, switchFilming } from './pins/rescans';
export type { KeptPins } from './pins/rescans';
export type {
  BoxAt,
  DiscardDone,
  ConversionDone,
  ConversionTarget
} from './pins/pins';
export {
  BAPTISM_COLLECTION,
  churchBookRefOf,
  collectionOf,
  recordKey,
  readRecord
} from './record';
export type { ChurchBookRef } from './record';
export { referencesOf } from './references';
export { openScanFolder } from './scans';
export type { Scans } from './scans';
export { claudeReader } from './vision/claude-reader';
export type { ClaudeReader } from './vision/claude-reader';
export { counting } from './vision/find';
export { pacedImages } from './vision/images';
export type { Region, Scan } from './vision/images';
export { cachedReader } from './vision/reader';
export type { Reader } from './vision/reader';
export { surveyVolume } from './vision/survey';
