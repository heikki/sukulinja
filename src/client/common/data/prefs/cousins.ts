// True when the chart shows the cousins of Root: the marriages and the kids of
// the Aunts/Uncles. It is off unless the user turns it on in Settings. A cookie
// keeps it (cookie.ts).

import { signal } from '@lit-labs/signals';

import { cookieOn, setCookieOn } from './cookie';

const COOKIE = 'sl-cousins';

export const cousinsOn = signal(cookieOn(COOKIE));

export function setCousinsOn(on: boolean) {
  setCookieOn(COOKIE, on);
  cousinsOn.set(on);
}
