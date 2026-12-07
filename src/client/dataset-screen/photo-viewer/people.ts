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
import type { Box, PhotoPerson } from '@/shared/types';

import '@/client/common/components/box-stage/side-pane';

// A click on a person selects them. A row with a Box also sends the Box with
// `box-reveal`, so a zoomed view moves to it. The Selected person is marked. A
// hover on the row of a person with a Box sends their key with `box-hover`. The
// row of the hovered Box on the Photo (`hovered`) is highlighted. Under the
// people, the title and description of the Photo show, if any. A click on them
// sends `edit-title`. Under them, the Origin of the Photo shows, if any. A
// click on it sends `edit-origin`.
@customElement('sl-photo-people')
class PhotoPeopleElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    paneRowsStyles,
    css`
      :host {
        display: contents;
      }

      .about {
        flex: none;
        padding: 0.4rem 0.75rem 0.6rem;
        border-top: 1px solid var(--border);
      }

      .about h3 {
        margin: 0 0 0.25rem;
      }

      .about button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--fg);
        font: inherit;
        font-size: 0.85rem;
        text-align: left;
        overflow-wrap: anywhere;
      }

      .about button:hover {
        color: var(--accent);
      }

      /* A long description scrolls, so the people keep their room. */
      .about .description {
        display: block;
        max-height: 8rem;
        margin-top: 0.2rem;
        overflow-y: auto;
        color: var(--muted);
        font-size: 0.8rem;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) people: PhotoPerson[] = [];
  @property({ attribute: false }) hovered: string | null = null;
  @property({ attribute: false }) origin: string | null = null;
  @property({ attribute: false }) texts: {
    title: string | null;
    description: string | null;
  } = { title: null, description: null };

  private hover(key: string | null) {
    this.dispatchEvent(new CustomEvent('box-hover', { detail: key }));
  }

  private reveal(box: Box) {
    this.dispatchEvent(new CustomEvent('box-reveal', { detail: box }));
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
            if (box !== null) this.reveal(box);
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

  private renderTexts() {
    const { title, description } = this.texts;
    if (title === null && description === null) return nothing;
    return html`<div slot="foot" class="about">
      <h3>${title === null ? 'Description' : 'Title'}</h3>
      <button
        title="Change the title"
        @click=${() => {
          this.dispatchEvent(new Event('edit-title'));
        }}
      >
        ${title}${
          description === null
            ? nothing
            : html`<span class="description">${description}</span>`
        }
      </button>
    </div>`;
  }

  private renderOrigin() {
    if (this.origin === null) return nothing;
    return html`<div slot="foot" class="about">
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
      ${this.renderTexts()} ${this.renderOrigin()}
    </sl-side-pane>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-people': PhotoPeopleElement;
  }
}
