import type { CornerTab } from '@/client/shared/components/corner-panel/panel';

export type CornerList =
  'reminders' | 'changes' | 'volumes' | 'photos' | 'assistant';

// The Assistant tab shows only when the Assistant is on (assistant-flag.ts).
const TABS: Array<CornerTab & { id: CornerList }> = [
  { id: 'volumes', label: 'Volumes' },
  { id: 'photos', label: 'Photos' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'changes', label: 'Changes' },
  { id: 'assistant', label: 'Assistant' }
];

export function tabsShown(assistant: boolean) {
  return assistant ? TABS : TABS.filter((t) => t.id !== 'assistant');
}

export function listsLabel(open: number, assistant = false) {
  const reminders = open === 1 ? '1 open Reminder' : `${open} open Reminders`;
  const lists = assistant
    ? 'Volumes, Photos, Reminders, Changes and Assistant'
    : 'Volumes, Photos, Reminders and Changes';
  return `${lists} (${reminders})`;
}
