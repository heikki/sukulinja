import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import {
  controlStyles,
  paneRowsStyles
} from '@/client/common/components/box-stage/styles';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { Point, Viewport } from '@/client/common/ui/pan-zoom';
import type { Box, PhotoPerson } from '@/shared/types';

import { captionOrder, fileSize, pixelSize } from './photo-boxes';

import '@/client/common/components/box-stage/side-pane';
import '@/client/common/components/context-menu';

// The people with a Box come first, in the order that a caption reads them:
// the top row first, and each row from left to right. Under them, the related people, with no Box
// (ADR-0046), have their own heading. A right-click on a related person offers
// their removal from the Photo.
//
// A click on a person selects them. A row with a Box also sends the Box with
// `box-reveal`, so a zoomed view moves to it. The Selected person is marked. A
// hover on the row of a person with a Box sends their key with `box-hover`. The
// row of the hovered Box on the Photo (`hovered`) is highlighted. Under the
// people, the details of the Photo show: its title, its date and place, and
// its description, if any. Under them is the size of the picture in pixels and
// the size of its file. Under the details, the Origin of the Photo shows, if
// any. A click on either sends `edit-details`.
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

      .about .when {
        display: block;
        margin-top: 0.1rem;
        color: var(--muted);
        font-size: 0.8rem;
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
  // The Photo of the people. The menu of a related person closes when it
  // changes.
  @property({ attribute: false }) photoId: number | null = null;
  @property({ attribute: false }) hovered: string | null = null;
  @property({ attribute: false }) origin: string | null = null;
  // The size of the shown picture, or null until it loads. `bytes` is the
  // size of its file, or null until the app tells it.
  @property({ attribute: false }) size: Viewport | null = null;
  @property({ attribute: false }) bytes: number | null = null;
  // The date has the form that the app shows.
  @property({ attribute: false }) details: {
    title: string | null;
    description: string | null;
    date: string | null;
    place: string | null;
  } = { title: null, description: null, date: null, place: null };

  // The menu of a related person, at its place in the positioned parent.
  @state() private menu: { personId: number; at: Point } | null = null;

  private openMenu(personId: number, row: HTMLElement, client: Point) {
    // A pending Tag comes first.
    if (this.state.photoViewer.pending.get() !== null) return;
    const parent = row.offsetParent?.getBoundingClientRect();
    this.menu = {
      personId,
      at: {
        x: client.x - (parent?.left ?? 0),
        y: client.y - (parent?.top ?? 0)
      }
    };
  }

  override willUpdate(changed: Map<string, unknown>) {
    if (changed.has('photoId')) this.menu = null;
  }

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
          @contextmenu=${(e: MouseEvent) => {
            e.preventDefault();
            if (box !== null) return;
            const row = e.currentTarget as HTMLElement;
            this.openMenu(personId, row, { x: e.clientX, y: e.clientY });
          }}
          @keydown=${(e: KeyboardEvent) => {
            // From the keyboard, Shift+F10 or the menu key opens it under the
            // row.
            if (box !== null) return;
            if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) {
              return;
            }
            e.preventDefault();
            const row = e.currentTarget as HTMLElement;
            const at = row.getBoundingClientRect();
            this.openMenu(personId, row, { x: at.left + 16, y: at.bottom });
          }}
        >
          <span class="name">${formatName(person)}</span>${
            dates === '' ? nothing : html`<span class="dates">(${dates})</span>`
          }
        </button>
      </li>
    `;
  }

  private edit() {
    this.dispatchEvent(new Event('edit-details'));
  }

  // The size of the picture and of its file, after they come.
  private sizeLine() {
    const { size, bytes } = this;
    const parts = [
      size === null ? null : pixelSize(size),
      bytes === null ? null : fileSize(bytes)
    ].filter((t) => t !== null);
    return parts.length === 0
      ? nothing
      : html`<span class="when">${parts.join(' · ')}</span>`;
  }

  // The section shows always, so a click can add the first title.
  private renderDetails() {
    const { title, description, date, place } = this.details;
    const when = [date, place].filter((t) => t !== null).join(' · ');
    return html`<div slot="foot" class="about">
      <h3>Details</h3>
      <button
        title="Change the details"
        @click=${() => {
          this.edit();
        }}
      >
        ${title}${when === '' ? nothing : html`<span class="when">${when}</span>`}${
          description === null
            ? nothing
            : html`<span class="description">${description}</span>`
        }${this.sizeLine()}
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
          this.edit();
        }}
      >
        ${this.origin}
      </button>
    </div>`;
  }

  private renderPeople() {
    if (this.people.length === 0) {
      return html`<p class="muted">No one is linked to or tagged here.</p>`;
    }
    const tagged = captionOrder(this.people);
    const related = this.people.filter((p) => p.box === null);
    return html`${
      tagged.length === 0
        ? nothing
        : html`<ul>
            ${tagged.map((p) => this.renderRow(p))}
          </ul>`
    }${
      related.length === 0
        ? nothing
        : html`<h3>Related people</h3>
            <ul aria-label="Related people">
              ${related.map((p) => this.renderRow(p))}
            </ul>`
    }`;
  }

  private renderMenu() {
    const { menu } = this;
    if (menu === null) return nothing;
    return html`<sl-context-menu
      .items=${[
        {
          label: 'Remove from photo',
          run: () => {
            void this.state.photoViewer.unrelate(menu.personId);
          }
        }
      ]}
      .at=${menu.at}
      @close=${() => {
        this.menu = null;
      }}
    ></sl-context-menu>`;
  }

  override render() {
    return html`<sl-side-pane heading="People here">
      ${this.renderPeople()} ${this.renderDetails()} ${this.renderOrigin()}
      ${this.renderMenu()}
    </sl-side-pane>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-people': PhotoPeopleElement;
  }
}
