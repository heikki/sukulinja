// The last open view of the Scan viewer or the Photo viewer in a dataset. So
// the next entry into the dataset opens them as they were (ADR-0036). A cookie
// for each dataset keeps it (prefs/cookie.ts).

import { currentSlug } from '@/client/common/data/current-slug';
import {
  dropCookie,
  keepCookie,
  readCookie
} from '@/client/common/data/prefs/cookie';
import type { AppState } from '@/client/common/state';
import type { ChangeOn } from '@/shared/types';

import { goTo } from './on';

const COOKIE_PREFIX = 'sl-viewer-';

// The selected person at that time. An entry into the dataset must select that
// person again before the view opens. The view is a source of the person, on
// its Link or in a search for one. Or it is an Image, after a move away from a
// Link. Or it is a Photo.
type ViewerKept = { personId: number } & (
  | { kind: 'citation'; citationId: number }
  | { kind: 'image'; volumeId: string; volume: string; image: number }
  | { kind: 'photo'; photoId: number }
);

function cookieName(slug: string | null) {
  return slug === null ? null : `${COOKIE_PREFIX}${slug}`;
}

function isKept(v: unknown): v is ViewerKept {
  if (typeof v !== 'object' || v === null) return false;
  const k: Record<string, unknown> = { ...v };
  function num(key: string) {
    return typeof k[key] === 'number';
  }
  if (!num('personId')) return false;
  if (k.kind === 'citation') return num('citationId');
  if (k.kind === 'photo') return num('photoId');
  return (
    k.kind === 'image' &&
    typeof k.volumeId === 'string' &&
    typeof k.volume === 'string' &&
    num('image')
  );
}

// The result is null when both are closed or no one is selected.
function viewerNow(state: AppState): ViewerKept | null {
  const personId = state.selected.id.get();
  if (personId === null) return null;
  const photo = state.photoViewer.opened.get();
  if (photo !== null) return { personId, kind: 'photo', photoId: photo.id };
  const { viewer } = state;
  if (viewer.opened.get() === null) return null;
  const source = viewer.source.get();
  if (source !== null && !viewer.away.get()) {
    return { personId, kind: 'citation', citationId: source.citation.id };
  }
  const volume = viewer.volume.get();
  if (volume === null) return null;
  return {
    personId,
    kind: 'image',
    volumeId: volume.id,
    volume: volume.label,
    image: viewer.image.get()
  };
}

function keptViewer(): ViewerKept | null {
  const name = cookieName(currentSlug());
  if (name === null) return null;
  const raw = readCookie(name);
  if (raw === undefined || raw === '') return null;
  try {
    const kept: unknown = JSON.parse(decodeURIComponent(raw));
    return isKept(kept) ? kept : null;
  } catch {
    return null;
  }
}

// The last written cookie, so the module writes it only when it changes.
let written: string | null = null;

function keepViewer(kept: ViewerKept | null) {
  const name = cookieName(currentSlug());
  if (name === null) return;
  const value = kept === null ? '' : JSON.stringify(kept);
  if (`${name}=${value}` === written) return;
  written = `${name}=${value}`;
  if (kept === null) dropCookie(name);
  else keepCookie(name, encodeURIComponent(value));
}

// Forgets the view with its dataset, so another dataset with the same name does
// not open it.
export function forgetViewer(slug: string) {
  dropCookie(`${COOKIE_PREFIX}${slug}`);
}

// Moves the view to the new slug of a renamed dataset.
export function moveViewer(from: string, to: string) {
  if (from === to) return;
  const kept = readCookie(`${COOKIE_PREFIX}${from}`);
  forgetViewer(from);
  if (kept !== undefined && kept !== '') {
    keepCookie(`${COOKIE_PREFIX}${to}`, kept);
  }
}

function keptOn(kept: ViewerKept): ChangeOn {
  if (kept.kind === 'citation') {
    return { ...kept, source: null, reference: null };
  }
  if (kept.kind === 'image') {
    const { volumeId, volume, image } = kept;
    return {
      kind: 'image',
      volumeId,
      volume,
      image,
      fileId: '',
      stale: false,
      personId: null
    };
  }
  return kept;
}

// The module keeps the view when the viewers and the selection change. The
// viewers save it when they move, and the chart saves it on each update. After
// the first draw of the chart, the kept view opens again when its person is
// selected. Until then, the module does not forget it.
export class ViewerMemory {
  private reopened = false;
  private reopening = false;

  static viewerMoved(state: AppState) {
    const now = viewerNow(state);
    if (now !== null) keepViewer(now);
  }

  chartDrawn(state: AppState) {
    if (!this.reopened) {
      this.reopened = true;
      const kept = keptViewer();
      if (kept === null) return;
      if (kept.personId !== state.selected.id.get()) {
        keepViewer(null);
        return;
      }
      this.reopening = true;
      goTo(state, keptOn(kept));
      return;
    }
    const open =
      state.viewer.opened.get() !== null ||
      state.photoViewer.opened.get() !== null;
    if (open) this.reopening = false;
    if (open || !this.reopening) keepViewer(viewerNow(state));
  }
}
