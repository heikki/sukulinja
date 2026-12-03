// The appearance choice of the viewer. 'system' follows the OS, and 'light' or
// 'dark' fix it. A fixed choice is on <html data-theme>. That attribute sets
// `color-scheme`, and so every `light-dark()` colour token (styles.css).
//
// A cookie keeps the choice (cookie.ts). The inline script in index.html reads
// the same cookie before the first paint. So the page never shows the other
// theme for a moment.

import { dropCookie, keepCookie } from './cookie';

export type Appearance = 'system' | 'light' | 'dark';

const COOKIE = 'sl-appearance';

export function currentAppearance(): Appearance {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function setAppearance(appearance: Appearance) {
  const root = document.documentElement;
  if (appearance === 'system') {
    delete root.dataset.theme;
    dropCookie(COOKIE);
  } else {
    root.dataset.theme = appearance;
    keepCookie(COOKIE, appearance);
  }
}
