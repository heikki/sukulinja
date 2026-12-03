// A cookie keeps each preference of the viewer, not localStorage. The server of
// the app gets a new port at each launch. So each launch has a new origin and
// new origin-keyed storage. The scope of a cookie is only the host.

const YEAR_S = 365 * 24 * 60 * 60;

// The value of the cookie `name`, or undefined if there is no such cookie.
export function readCookie(name: string) {
  const prefix = `${name}=`;
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
}

// Keeps `value` in the cookie `name` for a year.
export function keepCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

// Removes the cookie `name`.
export function dropCookie(name: string) {
  document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
}

// True when the cookie `name` holds "on".
export function cookieOn(name: string) {
  return readCookie(name) === 'on';
}

// Keeps "on" in the cookie `name`, or removes it.
export function setCookieOn(name: string, on: boolean) {
  if (on) keepCookie(name, 'on');
  else dropCookie(name);
}
