import type { Reminder } from '@/common/types';

// The Reminders of the list: the open ones, newest first in their order, then
// the done ones with `showDone`.
export function listed(all: Reminder[], showDone: boolean) {
  const open = all.filter((r) => r.done === null);
  return showDone ? [...open, ...all.filter((r) => r.done !== null)] : open;
}

// The number of open Reminders. It is null until they come.
export function openCount(all: Reminder[] | null | 'failed') {
  return Array.isArray(all) ? all.filter((r) => r.done === null).length : null;
}
