import { html, nothing } from 'lit';

import type { Viewer } from '@/client/state';

import type { Loading } from './frame';

import './rescan';
import './vision';

// The note for a new Astia scan of the Volume, along the top of the stage over
// any Image, shown or failed. It names the items that the switch to the new
// filming leaves out, and gives the choice. `retry` loads the Image again after
// the switch.
function rescanNote(retry: () => void) {
  return html`<sl-scan-rescan .retry=${retry}></sl-scan-rescan>`;
}

// The reason for a failed Image of an Offloaded Volume. The Volume keeps only
// its cited Images, or the others are in the offload folder on a disconnected
// drive.
export type Away = 'offloaded' | 'folder away';

function awayNote(away: Away, retry: (() => void) | null) {
  if (away === 'offloaded') {
    return html`
      <div class="note">
        <span>Offloaded</span>
        <span class="hint"
          >Only its cited images are kept. Download it in Volumes to see the
          rest.</span
        >
      </div>
    `;
  }
  return html`
    <div class="note">
      <span>Offload folder not connected</span>
      ${retry === null ? nothing : html`<button @click=${retry}>Retry</button>`}
    </div>
  `;
}

// The note over the stage during the load of the Image, or after a failure. It
// has a retry, unless `retry` is null, as for a replaced Astia filming. For an
// Offloaded Volume, it gives the reason (`away`). Over an already shown Image
// (`over`), the last Image or the thumbnail, it waits a moment before it shows.
// So a cached Image does not flash it.
function loadingNote(
  loading: Loading,
  over: boolean,
  retry: (() => void) | null,
  away: Away | null
) {
  if (loading === 'failed' && away !== null) return awayNote(away, retry);
  if (loading === 'failed') {
    return html`
      <div class="note">
        <span>Image unavailable</span>
        ${retry === null ? nothing : html`<button @click=${retry}>Retry</button>`}
      </div>
    `;
  }
  if (loading !== 'loading') return nothing;
  return html`
    <div class="note">
      <span class="loading ${over ? 'later' : ''}">Loading image…</span>
    </div>
  `;
}

// The notes over the stage: the load state of the Image, the new Astia scan of
// the Volume when there is one, and a Vision Match of the source. Over an Image
// of a replaced Astia filming, a failed Image has no retry.
export function stageNote(
  viewer: Viewer,
  shown: { loading: Loading; over: boolean; away: Away | null },
  retry: () => void
) {
  const old = viewer.oldFilming.get();
  const loading = loadingNote(
    shown.loading,
    shown.over,
    old ? null : retry,
    shown.away
  );
  const vision = html`<sl-scan-vision></sl-scan-vision>`;
  if (viewer.rescan.get() === null) return html`${loading}${vision}`;
  return html`${loading}${rescanNote(retry)}${vision}`;
}
