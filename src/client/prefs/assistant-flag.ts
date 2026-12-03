// True when the Assistant is on. It is off unless the user turns it on in
// Settings, because it is still a trial. When it is off, there is no Assistant
// tab and no key row. A cookie keeps it (cookie.ts).

import { signal } from '@lit-labs/signals';

import { cookieOn, setCookieOn } from './cookie';

const COOKIE = 'sl-assistant';

export const assistantOn = signal(cookieOn(COOKIE));

export function setAssistantOn(on: boolean) {
  setCookieOn(COOKIE, on);
  assistantOn.set(on);
}
