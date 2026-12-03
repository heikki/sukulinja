import { trackFocusRings } from './shared/ui/focus-ring';
import { quietUnhandledKeys } from './shared/ui/quiet-keys';

import './app';

// The Electrobun preload wraps these. It changes a URL write with ⌘ held (or
// just released) into a new window, which the app would open in the browser.
// The chart writes its URL on every card click and pan, so a ⌘-click would open
// a window. The own versions of the prototype are under the wrappers.
delete (history as Partial<History>).pushState;
delete (history as Partial<History>).replaceState;

trackFocusRings();
quietUnhandledKeys();

// The app draws its own menus. The WebKit menu is only useful for copy and
// paste in a text field, so the app keeps it only there.
window.addEventListener('contextmenu', (e) => {
  const [target] = e.composedPath();
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return;
  }
  e.preventDefault();
});
