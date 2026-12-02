// The keys of the chart. The arrows step the Selected box, and Enter makes its
// person Root. Only the header and rail of the dock open and close the dock.

import { targetOf } from '@/client/quiet-keys';
import type { KeyTarget } from '@/client/quiet-keys';

import type { Step } from './steps';

export type ChartKey = Step | 'root';

const KEYS: Record<string, ChartKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'root'
};

// These elements keep their keys while they have the focus.
const HOLDS_KEYS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], sl-ask, sl-settings, sl-scan-viewer, sl-photo-viewer';

const MODIFIERS = ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'] as const;

interface KeyPress {
  key: string;
  repeat: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

// The action of a press on `on` on the chart, if any. There is none with a held
// modifier or in a field. Enter presses a button or link instead. Only an arrow
// repeats while held.
export function chartKeyOf(press: KeyPress, on: KeyTarget) {
  if (MODIFIERS.some((m) => press[m])) return null;
  const key = KEYS[press.key];
  if (key === undefined || on === 'field') return null;
  if (key === 'root' && on === 'control') return null;
  return press.repeat && key === 'root' ? null : key;
}

// The action of a key on the chart. There is none while a dialog, a menu,
// Settings or a viewer has the focus.
export function chartKeyFrom(e: KeyboardEvent) {
  const path = e.composedPath();
  if (path.some((at) => at instanceof Element && at.matches(HOLDS_KEYS))) {
    return null;
  }
  return chartKeyOf(e, targetOf(path[0]));
}
