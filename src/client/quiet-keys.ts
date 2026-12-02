// WKWebView gives a key that the page does not handle to macOS, which beeps. So
// with no focused field, every key beeps. This module marks keys with no action
// as handled. It does not touch these keys: keys in a field, ⌘ and Ctrl
// shortcuts (of the app menu), Tab, Space and Enter on a button or link, and
// the scroll keys when there is something to scroll.

// The direction of each scroll key.
const SCROLLS: Record<string, 'x' | 'y'> = {
  'ArrowUp': 'y',
  'ArrowDown': 'y',
  'ArrowLeft': 'x',
  'ArrowRight': 'x',
  'PageUp': 'y',
  'PageDown': 'y',
  'Home': 'y',
  'End': 'y',
  ' ': 'y'
};

const PRESSES = new Set([' ', 'Enter']);

// The target of a key: a field for text, a button or link that the key can
// press, or anything else.
export type KeyTarget = 'field' | 'control' | 'other';

interface KeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
}

// `scrolls` tells if there is something to scroll in the direction of the key.
export function quiets(
  press: KeyPress,
  on: KeyTarget,
  scrolls: (axis: 'x' | 'y') => boolean
) {
  const { key } = press;
  if (press.metaKey || press.ctrlKey || key === 'Tab') return false;
  if (on === 'field') return false;
  if (on === 'control' && PRESSES.has(key)) return false;
  const axis = SCROLLS[key];
  return axis === undefined || !scrolls(axis);
}

export function targetOf(target: EventTarget | undefined): KeyTarget {
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  ) {
    return 'field';
  }
  return target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement
    ? 'control'
    : 'other';
}

// True when `at` scrolls in that direction: it has space, and the page or its
// overflow allows it.
function scrollsWay(at: Element, axis: 'x' | 'y') {
  const style = getComputedStyle(at);
  const overflow = axis === 'x' ? style.overflowX : style.overflowY;
  const room =
    axis === 'x'
      ? at.scrollWidth > at.clientWidth
      : at.scrollHeight > at.clientHeight;
  if (!room) return false;
  return (
    at === document.scrollingElement ||
    overflow === 'auto' ||
    overflow === 'scroll'
  );
}

// Finds an element that scrolls in that direction, up from `from` through the
// hosts of shadow roots. WebKit would scroll this element with the key.
function scrollerFrom(from: EventTarget | null, axis: 'x' | 'y') {
  let at = from instanceof Element ? from : null;
  while (at !== null) {
    if (scrollsWay(at, axis)) return true;
    const root = at.getRootNode();
    at = at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  }
  return false;
}

export function quietUnhandledKeys() {
  // With no focus, WebKit scrolls the last pressed element.
  let pressedOn: EventTarget | null = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      pressedOn = e.composedPath()[0] ?? null;
    },
    true
  );
  window.addEventListener('keydown', (e) => {
    const [target] = e.composedPath();
    const from = target === document.body ? pressedOn : (target ?? null);
    const scrolls = scrollerFrom.bind(null, from);
    if (quiets(e, targetOf(target), scrolls)) e.preventDefault();
  });
}
