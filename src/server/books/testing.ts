// The parts of the Books context for tests outside it: an Astia that answers
// from memory, the Juva parish to fill it with, and the openers of its parts.

export { fileId, memoryAstia } from './astia/memory-astia';
export type {
  MemoryArchive,
  MemoryAstia,
  MemoryVolume
} from './astia/memory-astia';
export { memorySshy, SSHY_LOGIN } from './sshy/memory-sshy';
export type { MemorySshy, MemorySshyBook } from './sshy/memory-sshy';
export {
  IMAGES,
  JUVA,
  VOLUMES,
  baptismCitation,
  juvaAstia,
  rippiCitation
} from './astia/test-parish';
export { memoryParishes } from './astia/parishes';
export { openImages } from './images';
export type { ImageKept, ImageSizeOf } from './images';
export { openStorage } from './storage';
export { openVolumeFacts } from './volume-facts';
