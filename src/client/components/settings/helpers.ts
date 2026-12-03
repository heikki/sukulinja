import type { StorageStatus } from '@/common/types';

// On Clear, it is everything except the kept data of Offloaded Volumes. On a
// cap below the used space, it is the data that Storage removes to fit. The
// result is null when nothing would go.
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

// The full path is the title.
export function folderName(path: string) {
  const parts = path.split('/').filter((part) => part !== '');
  const name = parts.at(-1) ?? path;
  if (parts[0] === 'Volumes' && parts.length > 2) {
    return `${parts[1]} › ${name}`;
  }
  return name;
}
