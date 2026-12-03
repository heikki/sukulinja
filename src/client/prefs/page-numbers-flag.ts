// True when the Scan viewer shows the counted page of an Image (ADR-0032). It
// is off unless the user turns it on in Settings. It helps to check a page
// survey with steps through a Volume. A cookie keeps it, for the reason in
// appearance.ts.

import { signal } from '@lit-labs/signals';

const COOKIE = 'sl-page-numbers';
const YEAR_S = 365 * 24 * 60 * 60;

function fromCookie() {
  return document.cookie.split('; ').includes(`${COOKIE}=on`);
}

export const pageNumbersOn = signal(fromCookie());

export function setPageNumbersOn(on: boolean) {
  document.cookie = on
    ? `${COOKIE}=on; path=/; max-age=${YEAR_S}; samesite=lax`
    : `${COOKIE}=; path=/; max-age=0; samesite=lax`;
  pageNumbersOn.set(on);
}
