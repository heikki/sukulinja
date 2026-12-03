// True when the Scan viewer shows the counted page of an Image (ADR-0032). It
// is off unless the user turns it on in Settings. It helps to check a page
// survey with steps through a Volume. A cookie keeps it (cookie.ts).

import { signal } from '@lit-labs/signals';

import { cookieOn, setCookieOn } from './cookie';

const COOKIE = 'sl-page-numbers';

export const pageNumbersOn = signal(cookieOn(COOKIE));

export function setPageNumbersOn(on: boolean) {
  setCookieOn(COOKIE, on);
  pageNumbersOn.set(on);
}
