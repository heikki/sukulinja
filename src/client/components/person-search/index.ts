import { css, html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { focusRingStyles } from '@/client/focus-ring';
import type { PersonRow } from '@/common/types';

import type { Point } from '../tree-view/emit';
import { formatDates, formatName } from '../tree-view/renderer';
import { SEARCH_ICON } from './icon';
import { matchPersons } from './match';

const MAX_RESULTS = 50;
const PAGE_STEP = 10;

export type PickEvent = CustomEvent<{ id: number }>;

// The Find person combobox. The focus stays in the input while the arrow keys
// move the highlighted result (aria-activedescendant). So nothing stops the
// typing. Enter or a click sends `pick` with the id of the person and clears
// the query.
@customElement('sl-person-search')
class PersonSearchElement extends LitElement {
  static override styles = [
    focusRingStyles,
    css`
      :host {
        display: block;
        position: relative;
      }

      /* The same height and frame as the Settings gear next to it. So the
       two look like one quiet group, not like a form field. */
      input {
        -webkit-user-select: text;
        width: 100%;
        height: 2rem;
        box-sizing: border-box;
        padding: 0 0.6rem 0 1.85rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--muted);
        font: inherit;
        font-size: 0.875rem;
        appearance: none;
      }

      input::placeholder {
        color: var(--muted);
      }

      input:focus {
        outline: none;
        border-color: var(--accent);
        color: var(--fg);
      }

      .icon {
        position: absolute;
        top: 50%;
        left: 0.6rem;
        display: flex;
        transform: translateY(-50%);
        color: var(--muted);
        pointer-events: none;
      }

      .icon svg {
        width: 0.875rem;
        height: 0.875rem;
      }

      .results {
        position: absolute;
        top: calc(100% + 2px);
        left: 0;
        width: 100%;
        max-height: 320px;
        overflow-y: auto;
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 6px;
        box-shadow: 0 4px 12px var(--shadow);
        z-index: 20;
      }

      .results button {
        display: block;
        width: 100%;
        text-align: left;
        padding: 0.4rem 0.6rem;
        background: transparent;
        color: var(--fg);
        border: 0;
        border-bottom: 1px solid var(--border);
        font: inherit;
        font-size: 0.875rem;
        cursor: pointer;
      }

      .results button[aria-selected='true'] {
        background: color-mix(in srgb, var(--accent) 18%, transparent);
      }

      .meta {
        color: var(--muted);
        font-size: 0.85em;
        margin-left: 0.4em;
      }
    `
  ];

  @property({ attribute: false }) persons = new Map<number, PersonRow>();

  @state() private query = '';
  // Goes back to the top match at each change of the query, so Enter picks the
  // best match.
  @state() private active = 0;

  private results() {
    return matchPersons(this.persons.values(), this.query, MAX_RESULTS);
  }

  // WebKit sends a mousemove when the list scrolls under a pointer at rest. So
  // a hover moves the highlight only after a real move of the pointer. Else an
  // arrow key past the fold would jump back to the row under the mouse.
  private pointer: Point = { x: NaN, y: NaN };

  private hover(e: MouseEvent, i: number) {
    if (e.clientX === this.pointer.x && e.clientY === this.pointer.y) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.active = i;
  }

  // Puts the cursor in the search, and selects the query for a replacement.
  focusInput() {
    const input = this.renderRoot.querySelector('input');
    input?.focus();
    input?.select();
  }

  private pick(id: number) {
    this.query = '';
    this.dispatchEvent(new CustomEvent('pick', { detail: { id } }));
  }

  private readonly onInput = (e: InputEvent) => {
    this.query = (e.target as HTMLInputElement).value;
    this.active = 0;
  };

  private readonly onKeydown = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      if (this.query === '') return;
      e.preventDefault();
      this.query = '';
      return;
    }
    // Lets the focus move, but closes the list behind it.
    if (e.key === 'Tab') {
      this.query = '';
      return;
    }
    const results = this.results();
    if (results.length === 0) return;
    const last = results.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        this.active = this.active >= last ? 0 : this.active + 1;
        break;
      case 'ArrowUp':
        this.active = this.active <= 0 ? last : this.active - 1;
        break;
      case 'PageDown':
        this.active = Math.min(this.active + PAGE_STEP, last);
        break;
      case 'PageUp':
        this.active = Math.max(this.active - PAGE_STEP, 0);
        break;
      case 'Enter': {
        const p = results[this.active];
        if (p !== undefined) this.pick(p.id);
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  };

  override updated(changed: PropertyValues) {
    if (changed.has('active')) {
      this.renderRoot
        .querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest' });
    }
  }

  override render() {
    const results = this.results();
    const open = results.length > 0;
    return html`
      <span class="icon">${SEARCH_ICON}</span>
      <input
        type="search"
        placeholder="Find person…"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="results"
        aria-expanded=${open ? 'true' : 'false'}
        aria-activedescendant=${open ? `result-${this.active}` : nothing}
        .value=${this.query}
        @input=${this.onInput}
        @keydown=${this.onKeydown}
      />
      ${
        open
          ? html`<div
              class="results"
              id="results"
              role="listbox"
              tabindex="-1"
              @mousedown=${(e: MouseEvent) => {
                // The focus stays in the input, which handles the arrow keys.
                // Clicks here do not take it. tabindex -1 stops WebKit from
                // making the scroll list a Tab stop.
                e.preventDefault();
              }}
            >
              ${results.map((p, i) => {
                const dates = formatDates(p);
                return html`
                  <button
                    id="result-${i}"
                    role="option"
                    tabindex="-1"
                    aria-selected=${i === this.active ? 'true' : 'false'}
                    @mousemove=${(e: MouseEvent) => {
                      this.hover(e, i);
                    }}
                    @click=${() => {
                      this.pick(p.id);
                    }}
                  >
                    ${formatName(p)}
                    ${
                      dates.length > 0
                        ? html`<span class="meta">(${dates})</span>`
                        : nothing
                    }
                  </button>
                `;
              })}
            </div>`
          : nothing
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-search': PersonSearchElement;
  }
}
