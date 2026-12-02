import type { StorageStatus } from '@/common/types';

const MB = 1024 ** 2;
const GB = 1024 ** 3;

// A size as Settings shows it: whole MB below a GB, then GB with one decimal,
// without a trailing .0.
export function formatBytes(bytes: number) {
  if (bytes < GB) return `${Math.round(bytes / MB)} MB`;
  return `${Number((bytes / GB).toFixed(1))} GB`;
}

// The disk space that a pick in the Storage row of Settings would remove, for a
// question first. On Clear, it is everything except the kept data of Offloaded
// Volumes. On a cap below the used space, it is the data that Storage removes
// to fit. The result is null when nothing would go.
export type StorageDrop =
  | { kind: 'clear'; bytes: number; kept: number }
  | { kind: 'cap'; cap: number; bytes: number };

export function clearDrop({
  used,
  kept
}: Pick<StorageStatus, 'used' | 'kept'>): StorageDrop | null {
  return used > kept ? { kind: 'clear', bytes: used - kept, kept } : null;
}

export function capDrop(used: number, cap: number): StorageDrop | null {
  return used > cap ? { kind: 'cap', cap, bytes: used - cap } : null;
}

// A folder as Settings names it: the name of the folder, after the name of its
// drive when the drive is under /Volumes. The full path is the title.
export function folderName(path: string) {
  const parts = path.split('/').filter((part) => part !== '');
  const name = parts.at(-1) ?? path;
  if (parts[0] === 'Volumes' && parts.length > 2) {
    return `${parts[1]} › ${name}`;
  }
  return name;
}
