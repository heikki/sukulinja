// The appearance choice of the viewer. 'system' follows the OS, and 'light' or
// 'dark' fix it. A fixed choice is on <html data-theme>. That attribute sets
// `color-scheme`, and so every `light-dark()` colour token (styles.css).
//
// A cookie keeps the choice, not localStorage. The server of the app gets a new
// port at each launch, so each launch has a new origin and new origin-keyed
// storage. Cookies use only the host. The inline script in index.html reads the
// same cookie before the first paint, so the page never shows the other theme
// for a moment.

export type Appearance = 'system' | 'light' | 'dark';

const COOKIE = 'sl-appearance';
const YEAR_S = 365 * 24 * 60 * 60;

export function currentAppearance(): Appearance {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function setAppearance(appearance: Appearance) {
  const root = document.documentElement;
  if (appearance === 'system') {
    delete root.dataset.theme;
    document.cookie = `${COOKIE}=; path=/; max-age=0; samesite=lax`;
  } else {
    root.dataset.theme = appearance;
    document.cookie = `${COOKIE}=${appearance}; path=/; max-age=${YEAR_S}; samesite=lax`;
  }
}
