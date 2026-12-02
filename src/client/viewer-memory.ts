// The last open view of the Scan viewer or the Photo viewer in a dataset. So
// the next entry into the dataset opens them as they were (ADR-0036). A cookie
// for each dataset keeps it, for the reason in appearance.ts.

import { currentSlug } from '@/client/current-slug';
import { goTo } from '@/client/on';
import type { AppState } from '@/client/state';
import type { ChangeOn } from '@/common/types';

const COOKIE_PREFIX = 'sl-viewer-';
const YEAR_S = 365 * 24 * 60 * 60;

// The selected person at that time. An entry into the dataset must select that
// person again before the view opens. The view is a source of the person, on
// its Link or in a search for one. Or it is an Image, after a move away from a
// Link. Or it is a Photo.
export type ViewerKept = { personId: number } & (
  | { kind: 'citation'; citationId: number }
  | { kind: 'image'; volumeId: string; volume: string; image: number }
  | { kind: 'photo'; photoId: number }
);

function cookieName(slug: string | null) {
  return slug === null ? null : `${COOKIE_PREFIX}${slug}`;
}

function isKept(v: unknown): v is ViewerKept {
  if (typeof v !== 'object' || v === null) return false;
  const k = v as Record<string, unknown>;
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

// The current view of the viewers. The result is null when both are closed or
// no one is selected.
export function viewerNow(state: AppState): ViewerKept | null {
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
  const prefix = `${name}=`;
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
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
  document.cookie =
    kept === null
      ? `${name}=; path=/; max-age=0; samesite=lax`
      : `${name}=${encodeURIComponent(value)}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

// Forgets the view with its dataset, so another dataset with the same name does
// not open it.
export function forgetViewer(slug: string) {
  document.cookie = `${COOKIE_PREFIX}${slug}=; path=/; max-age=0; samesite=lax`;
}

// The target to open it again, as a Change goes to its target.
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

  // Each time the viewers show a new view.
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
