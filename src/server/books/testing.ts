// The parts of the Books context for tests outside it: an Astia that answers
// from memory, and the Juva parish to fill it with.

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
