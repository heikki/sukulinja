// The person dock of the chart: its width, whether it is open, and its open
// sections. A cookie keeps each (cookie.ts).

import { cookieOn, keepCookie, readCookie, setCookieOn } from './cookie';

const WIDTH_COOKIE = 'sl-details-width';
const OPEN_COOKIE = 'sl-details-open';
const SECTIONS_COOKIE = 'sl-details-sections';
const DEFAULT_WIDTH_PX = 380;

export function detailsWidth() {
  const raw = readCookie(WIDTH_COOKIE);
  const w = Number(raw);
  return raw === undefined || !Number.isFinite(w) ? DEFAULT_WIDTH_PX : w;
}

export function setDetailsWidth(px: number) {
  keepCookie(WIDTH_COOKIE, String(Math.round(px)));
}

// The sections of the panel that were open at the last visit, so they open
// again. At first, none is open.
export function sectionsOpened() {
  const on = new Set(readCookie(SECTIONS_COOKIE)?.split('.') ?? []);
  return {
    family: on.has('family'),
    facts: on.has('facts'),
    notes: on.has('notes'),
    photos: on.has('photos'),
    sources: on.has('sources')
  };
}

export function setSectionsOpened(opened: Record<string, boolean>) {
  const on = Object.keys(opened).filter((k) => opened[k] === true);
  keepCookie(SECTIONS_COOKIE, on.join('.'));
}

export function detailsOpen() {
  return cookieOn(OPEN_COOKIE);
}

export function setDetailsOpen(open: boolean) {
  setCookieOn(OPEN_COOKIE, open);
}
