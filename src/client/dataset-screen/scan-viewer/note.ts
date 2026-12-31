import { html, nothing } from 'lit';

import type { Viewer } from '@/client/common/state';

import type { Loading } from './frame';

import './pages/rescan';
import './vision/vision';

// It names the items that the switch to the new filming leaves out, and gives
// the choice. `retry` loads the Image again after the switch.
function rescanNote(retry: () => void) {
  return html`<sl-scan-rescan .retry=${retry}></sl-scan-rescan>`;
}

// The Volume keeps only its cited Images, or the others are in the offload
// folder on a disconnected drive.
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
// Offloaded Volume, it gives the reason (`away`). `problem` is the reason in the
// words of the app, if it is known. Over an already shown Image
// (`over`), the last Image or the thumbnail, it waits a moment before it shows.
// So a cached Image does not flash it.
function loadingNote(
  loading: Loading,
  over: boolean,
  retry: (() => void) | null,
  { away, problem }: { away: Away | null; problem: string | null }
) {
  if (loading === 'failed' && away !== null) return awayNote(away, retry);
  if (loading === 'failed') {
    return html`
      <div class="note">
        <span>Image unavailable</span>
        ${problem === null ? nothing : html`<span class="hint">${problem}</span>`}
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

// Over an Image of a replaced Astia filming, a failed Image has no retry.
export function stageNote(
  viewer: Viewer,
  shown: { loading: Loading; over: boolean; away: Away | null },
  retry: () => void
) {
  const old = viewer.filming.old.get();
  const loading = loadingNote(shown.loading, shown.over, old ? null : retry, {
    away: shown.away,
    problem: viewer.sshy.problem.get()
  });
  const vision = html`<sl-scan-vision></sl-scan-vision>`;
  if (viewer.filming.rescan.get() === null) return html`${loading}${vision}`;
  return html`${loading}${rescanNote(retry)}${vision}`;
}
