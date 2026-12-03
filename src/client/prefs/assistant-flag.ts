// True when the Assistant is on. It is off unless the user turns it on in
// Settings, because it is still a trial. When it is off, there is no Assistant
// tab and no key row. A cookie keeps it, for the reason in appearance.ts.

import { signal } from '@lit-labs/signals';

const COOKIE = 'sl-assistant';
const YEAR_S = 365 * 24 * 60 * 60;

function fromCookie() {
  return document.cookie.split('; ').includes(`${COOKIE}=on`);
}

export const assistantOn = signal(fromCookie());

export function setAssistantOn(on: boolean) {
  document.cookie = on
    ? `${COOKIE}=on; path=/; max-age=${YEAR_S}; samesite=lax`
    : `${COOKIE}=; path=/; max-age=0; samesite=lax`;
  assistantOn.set(on);
}
