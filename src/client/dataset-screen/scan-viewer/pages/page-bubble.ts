import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { cross, crossStyles } from '@/client/common/components/box-stage/close';
import { ApiError } from '@/client/common/data/dataset-api';
import { pageNumbersOn } from '@/client/common/data/prefs/page-numbers-flag';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { targetOf } from '@/client/common/ui/event-target';
import { keepPointer } from '@/client/common/ui/keep-pointer';
import type { ImagePages } from '@/shared/types';

import { typedPages } from './typed-pages';

const HOW = {
  vision: 'Read on this Image by the vision model',
  sshy: 'From the index of SSHY',
  hand: 'Set on this Image by hand'
};

function nameOf({ pages, skipped }: ImagePages) {
  if (pages.length === 1) return `page ${pages[0]}`;
  if (pages.length > 1) return `pages ${pages[0]}–${pages.at(-1)}`;
  return skipped === undefined
    ? 'skipped'
    : `skipped · images ${skipped.from}–${skipped.to}`;
}

function titleOf({ by, skipped }: ImagePages) {
  if (by !== null) return `${HOW[by]}. Click to correct it`;
  return skipped === undefined
    ? 'Counted, not read here. Click to set the page written on this Image'
    : `Skipped between Images ${skipped.from} and ${skipped.to}, set to have no page. Click to set the page written on this Image, the rest still skipped`;
}

// The counted page of the Image (ADR-0032), when Settings turns it on. It is a
// transparent bubble over the top left corner of the scan, where the page
// number is.
//
// - The page comes from a reading there, by the vision model (with the tag AI)
//   or by hand. Else it is counted (≈) from the Page pins around it, or from
//   the book numbering when there are no pins.
// - A click takes the page on the Image, or the two pages of a spread ("4-5").
//   Or it takes nothing, for an Image without a page number. Such an Image does
//   not count.
// - A skip before or after an Image without a page number also covers the
//   Images between, if no pin is between. The run shows as "skipped · images
//   12–40" at its two ends, and as "≈ skipped · images 12–40" between. A set
//   page in a run splits it.
// - Enter sets the pages by hand. The estimates around the Image count from
//   them. Escape, or a click at another place, changes nothing.
// - A page that is read or set here has a × next to it. The × removes it, and
//   the Image is then counted. A later survey can read it again.
// - A Volume with page numbers marked as checked shows them locked. It shows
//   nothing on an Image that does not count.
// - Pointer and wheel input stays here, so a press does not pan.
@customElement('sl-scan-page')
class ScanPageElement extends SignalWatcher(LitElement) {
  static override styles = [
    crossStyles,
    css`
      :host {
        position: absolute;
        top: 0.75rem;
        left: 0.75rem;
        z-index: 2;
        /* The bubble and its × stay on one line, for any width of the
           scan. */
        white-space: nowrap;
      }

      /* A separate block, as a button is, for a button and for the locked
       span. */
      .bubble {
        display: inline-block;
        padding: 0.3rem 0.7rem;
        border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
        border-radius: 999px;
        background: color-mix(in srgb, var(--card) 55%, transparent);
        backdrop-filter: blur(6px);
        color: var(--fg);
        font: inherit;
        /* A set value, not the font value, so the × of the viewers has the
           same height. */
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        cursor: text;
      }

      /* Counted from the pins around it, not read here, so it is dimmer. */
      .bubble.counted {
        color: color-mix(in srgb, var(--muted) 75%, transparent);
      }

      /* Marked as checked: it shows, but no change is possible. */
      .bubble.locked {
        cursor: default;
      }

      input.bubble {
        width: 9ch;
        outline: none;
      }

      /* A reading by the vision model has a small tag, which separates it
       from a page set by hand. */
      .ai {
        margin-left: 0.35rem;
        padding: 0 0.3rem;
        border-radius: 4px;
        background: color-mix(in srgb, var(--accent) 30%, transparent);
        font-size: 0.7em;
        font-weight: 600;
        vertical-align: 0.1em;
      }

      /* A square around its ×, as the × of the viewers is. */
      .remove {
        margin-left: 0.25rem;
        padding: 0.3rem;
        cursor: pointer;
      }

      .refused {
        margin: 0.35rem 0 0;
        white-space: normal;
        color: var(--danger);
        font-size: 0.8rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private editing = false;
  @state() private refused: string | null = null;

  override connectedCallback() {
    super.connectedCallback();
    keepPointer(this);
  }

  private async save(pages: number[] | null) {
    try {
      await this.state.viewer.pages.setHere(pages);
      this.editing = false;
      this.refused = null;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.refused = err.message;
    }
  }

  private renderEditing(pages: number[]) {
    return html`<input
      class="bubble"
      type="text"
      aria-label="Page"
      .value=${pages.join('-')}
      @keydown=${(e: KeyboardEvent) => {
        const input = targetOf(e, HTMLInputElement);
        if (e.key === 'Escape') {
          e.stopPropagation();
          this.editing = false;
          this.refused = null;
        } else if (e.key === 'Enter') {
          const pages = typedPages(input.value);
          if (pages === null) {
            this.refused = 'A page, a spread’s two such as 4-5, or none.';
          } else {
            void this.save(pages);
          }
        } else {
          return;
        }
        e.preventDefault();
      }}
      @blur=${() => {
        this.editing = false;
        this.refused = null;
      }}
    />`;
  }

  override updated() {
    if (!this.editing) return;
    const input = this.renderRoot.querySelector('input');
    if (input !== null && this.shadowRoot?.activeElement !== input) {
      input.focus();
      input.select();
    }
  }

  private renderShown(here: ImagePages) {
    const { pages, by } = here;
    const locked = this.state.viewer.pages.locked.get();
    if (locked && pages.length === 0) return nothing;
    const named = nameOf(here);
    if (locked) {
      return html`<span
        class="bubble locked"
        title="This Volume's page numbers are marked checked. Unmark them from the menu to change them"
        >${named}</span
      >`;
    }
    return html`<button
      class=${by === null ? 'bubble counted' : 'bubble'}
      title=${titleOf(here)}
      @click=${() => {
        this.editing = true;
      }}
    >
      ${by === null ? `≈ ${named}` : named}
      ${by === 'vision' ? html`<span class="ai">AI</span>` : nothing}
    </button>`;
  }

  private renderRemove({ skipped }: ImagePages) {
    const said =
      skipped === undefined
        ? 'Take away this page; the Image is then counted'
        : `Take away this end of the Images ${skipped.from}–${skipped.to} skipped; those between are then counted, unless it joins another skip`;
    return html`<button
      class="bubble remove"
      title=${said}
      aria-label=${
        skipped === undefined ? 'Take away this page' : 'Take away this skip'
      }
      @click=${() => {
        void this.save(null);
      }}
    >
      ${cross}
    </button>`;
  }

  override render() {
    const here = pageNumbersOn.get()
      ? this.state.viewer.pages.here.get()
      : null;
    if (here === null) return nothing;
    if (this.editing) {
      // The shown pages, counted or not, so Enter keeps the two pages of a
      // spread.
      return html`${this.renderEditing(here.pages)}
      ${this.refused === null ? nothing : html`<p class="refused">${this.refused}</p>`}`;
    }
    const locked = this.state.viewer.pages.locked.get();
    return html`${this.renderShown(here)}
    ${here.by === null || locked ? nothing : this.renderRemove(here)}
    ${this.refused === null ? nothing : html`<p class="refused">${this.refused}</p>`}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-page': ScanPageElement;
  }
}
