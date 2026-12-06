import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import {
  controlStyles,
  paneRowsStyles
} from '@/client/common/components/box-stage/styles';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { PhotoPerson } from '@/shared/types';

import '@/client/common/components/box-stage/side-pane';

// A click on a person selects them. The Selected person is marked. A hover on
// the row of a person with a Box sends their key with `box-hover`. The row of
// the hovered Box on the Photo (`hovered`) is highlighted. Under the people,
// the Origin of the Photo shows, if any. A click on it sends `edit-origin`.
@customElement('sl-photo-people')
class PhotoPeopleElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    paneRowsStyles,
    css`
      :host {
        display: contents;
      }

      .origin {
        flex: none;
        padding: 0.4rem 0.75rem 0.6rem;
        border-top: 1px solid var(--border);
      }

      .origin h3 {
        margin: 0 0 0.25rem;
      }

      .origin button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--fg);
        font: inherit;
        font-size: 0.85rem;
        text-align: left;
        overflow-wrap: anywhere;
      }

      .origin button:hover {
        color: var(--accent);
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) people: PhotoPerson[] = [];
  @property({ attribute: false }) hovered: string | null = null;
  @property({ attribute: false }) origin: string | null = null;

  private hover(key: string | null) {
    this.dispatchEvent(new CustomEvent('box-hover', { detail: key }));
  }

  private renderRow({ personId, box }: PhotoPerson) {
    const person = this.state.tree.people.get().persons.get(personId);
    if (person === undefined) return nothing;
    const current = personId === this.state.selected.id.get();
    const key = box === null ? null : String(personId);
    const hovered = key !== null && key === this.hovered;
    const dates = formatDates(person);
    return html`
      <li>
        <button
          class="row ${current ? 'current' : ''} ${hovered ? 'hovered' : ''}"
          aria-current=${current ? 'true' : nothing}
          @click=${() => {
            this.state.chart.select(personId);
          }}
          @mouseenter=${() => {
            if (key !== null) this.hover(key);
          }}
          @mouseleave=${() => {
            if (key !== null) this.hover(null);
          }}
        >
          <span class="name">${formatName(person)}</span>${
            dates === '' ? nothing : html`<span class="dates">(${dates})</span>`
          }
        </button>
      </li>
    `;
  }

  private renderOrigin() {
    if (this.origin === null) return nothing;
    return html`<div slot="foot" class="origin">
      <h3>Origin</h3>
      <button
        title="Change the origin"
        @click=${() => {
          this.dispatchEvent(new Event('edit-origin'));
        }}
      >
        ${this.origin}
      </button>
    </div>`;
  }

  override render() {
    return html`<sl-side-pane heading="People here">
      ${
        this.people.length === 0
          ? html`<p class="muted">No one is linked to or tagged here.</p>`
          : html`<ul>
              ${this.people.map((p) => this.renderRow(p))}
            </ul>`
      }
      ${this.renderOrigin()}
    </sl-side-pane>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-people': PhotoPeopleElement;
  }
}
