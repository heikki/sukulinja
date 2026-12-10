import { css, html, nothing } from 'lit';

import type { Viewer } from '@/client/common/state';

export const awayStyles = css`
  .away {
    margin: 0;
    color: var(--muted);
  }

  .away button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
  }

  .away button:hover {
    text-decoration: underline;
  }
`;

// The pending Box stays on its Image while the viewer shows other Images of the
// Volume. This line names that Image. Go back shows that Image again, as Esc
// does. Move here moves the Box to the shown Image, at the same place. A
// read-only Volume gets no Move here.
export function renderAway(viewer: Viewer) {
  const at = viewer.change.boxAway.get();
  if (at === null) return nothing;
  const move = viewer.filming.old.get()
    ? nothing
    : html`·
        <button
          @click=${() => {
            viewer.change.moveHere();
          }}
        >
          Move here
        </button>`;
  return html`<p class="away">
    Box on Image ${at} ·
    <button
      @click=${() => {
        viewer.change.toBox();
      }}
    >
      Go back
    </button>
    ${move}
  </p>`;
}
