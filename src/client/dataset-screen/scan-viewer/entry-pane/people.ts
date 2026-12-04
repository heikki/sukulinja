import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import {
  controlStyles,
  paneRowsStyles
} from '@/client/common/components/box-stage/styles';
import { rowName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { Box, VolumeCitation } from '@/shared/types';

import {
  boxOf,
  citedImages,
  groupCitations,
  imageOf,
  rowDates
} from './citations';
import { PANE_PX } from './edit-styles';

import '@/client/common/components/box-stage/side-pane';

// The time that the last list stays during the load of the citations of the
// next Volume. After it, the pane shows a note about the search.
const HOLD_MS = 300;

// A click picks a person. A row with an entry on the shown Image also sends its
// Box with `box-reveal`, so a zoomed view moves to it. The citation of the viewer
// is marked. A hover on a row with an entry on the scan sends the key of the
// entry with `box-hover`. The rows of the highlighted entry on the scan
// (`hovered`) are highlighted. At its foot, in a quiet style, are the Images of
// the Volume that citations link, each as a link to it.
@customElement('sl-scan-people')
class ScanPeopleElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    paneRowsStyles,
    css`
      :host {
        display: contents;
      }

      nav {
        flex: none;
        max-height: 30%;
        overflow-y: auto;
        padding: 0.4rem 0.75rem 0.6rem;
        border-top: 1px solid var(--border);
        color: var(--muted);
        font-size: 0.75rem;
      }

      nav h3 {
        margin: 0 0 0.25rem;
      }

      nav ol {
        display: flex;
        flex-wrap: wrap;
        gap: 0.1rem 0.15rem;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      nav button {
        min-width: 1.6rem;
        padding: 0.05rem 0.25rem;
        border: 0;
        border-radius: 4px;
        background: none;
        color: var(--muted);
        font: inherit;
        font-variant-numeric: tabular-nums;
      }

      nav button:hover {
        color: var(--accent);
      }

      nav button[aria-current='true'] {
        background: var(--bg);
        color: var(--fg);
        font-weight: 600;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private get persons() {
    return this.state.tree.people.get().persons;
  }
  @property({ attribute: false }) hovered: string | null = null;

  // After a move to another Volume, the last list stays until the new citations
  // come. So the pane does not flash a one-line note. The note shows only when
  // the wait is long enough to see.
  private last: { rows: VolumeCitation[]; image: number } | null = null;
  @state() private waitedLong = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly nameOf = (row: VolumeCitation) => rowName(this.persons, row);

  override willUpdate() {
    const { citations, image } = this.state.viewer;
    const rows = citations.get();
    if (rows !== null) {
      this.stopHold();
      this.waitedLong = false;
      if (Array.isArray(rows)) this.last = { rows, image: image.get() };
    } else if (this.holdTimer === null && !this.waitedLong) {
      this.holdTimer = setTimeout(() => {
        this.holdTimer = null;
        this.waitedLong = true;
      }, HOLD_MS);
    }
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.stopHold();
  }

  private stopHold() {
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
  }

  private hover(key: string | null) {
    this.dispatchEvent(new CustomEvent('box-hover', { detail: key }));
  }

  private reveal(box: Box) {
    this.dispatchEvent(new CustomEvent('box-reveal', { detail: box }));
  }

  private renderRow(row: VolumeCitation) {
    const current =
      row.citation.id === this.state.viewer.source.get()?.citation.id;
    const key = boxOf(row) === null ? null : row.citation.recordKey;
    const hovered = key !== null && key === this.hovered;
    const dates = rowDates(this.persons, row);
    return html`
      <li>
        <button
          class="row ${current ? 'current' : ''} ${hovered ? 'hovered' : ''}"
          aria-current=${current ? 'true' : nothing}
          @click=${() => {
            this.state.chart.pick(row);
            const box = boxOf(row);
            const here = imageOf(row) === this.state.viewer.image.get();
            if (box !== null && here) this.reveal(box);
          }}
          @mouseenter=${() => {
            if (key !== null) this.hover(key);
          }}
          @mouseleave=${() => {
            if (key !== null) this.hover(null);
          }}
        >
          <span class="name">${this.nameOf(row)}</span>${
            dates === '' ? nothing : html`<span class="dates">(${dates})</span>`
          }
        </button>
      </li>
    `;
  }

  private renderList() {
    const { citations, image } = this.state.viewer;
    const rows = citations.get();
    if (Array.isArray(rows)) return this.renderGroups(rows, image.get());
    if (rows === null && this.last !== null && !this.waitedLong) {
      return this.renderGroups(this.last.rows, this.last.image);
    }
    return html`<p class="muted">
      ${rows === 'failed' ? 'People unavailable' : 'Finding people…'}
    </p>`;
  }

  private renderGroups(rows: VolumeCitation[], image: number) {
    const groups = groupCitations(rows, image, this.nameOf);
    if (groups.length === 0) {
      return html`<p class="muted">No one in the tree is linked here.</p>`;
    }
    return groups.map(
      (g) => html`
        ${g.label === null ? nothing : html`<h3>${g.label}</h3>`}
        <ul>
          ${g.rows.map((r) => this.renderRow(r))}
        </ul>
      `
    );
  }

  // The shown Image is marked.
  private renderCited() {
    const { citations, image } = this.state.viewer;
    const rows = citations.get();
    const images = Array.isArray(rows) ? citedImages(rows) : [];
    if (images.length === 0) return nothing;
    const here = image.get();
    return html`<nav slot="foot" aria-label="Cited images">
      <h3>Cited images</h3>
      <ol>
        ${images.map(
          (n) =>
            html`<li>
              <button
                aria-current=${n === here ? 'true' : nothing}
                @click=${() => {
                  this.state.viewer.show(n);
                }}
              >
                ${n}
              </button>
            </li>`
        )}
      </ol>
    </nav>`;
  }

  override render() {
    return html`<sl-side-pane heading="People here" .width=${PANE_PX}
      >${this.renderList()}${this.renderCited()}</sl-side-pane
    >`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-people': ScanPeopleElement;
  }
}
