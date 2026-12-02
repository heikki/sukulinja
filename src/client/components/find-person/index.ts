import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { modalUp } from '@/client/modals';
import { reducedMotion } from '@/client/pan-zoom';
import type { PersonRow } from '@/common/types';

import { closeCornerPopovers } from '../corner-panel/popover';
import type { PickEvent } from '../person-search';
import { SEARCH_ICON } from '../person-search/icon';

import '../corner-panel/button';
import '../person-search';

const MORPH_MS = 200;
// Ease-out cubic, as for the slide of the dock and the folds.
const EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';

// Find person in the corner of the chart. It is a magnifier button next to the
// lists and Settings. A click or ⌘F (Ctrl+F on other systems) changes it into
// the search field. It changes back after a pick, after Esc on an empty query,
// or when the focus moves to another place in the window. The person search
// owns the field and its results. This element keeps only the show state, and
// grows the field from the width of the button and back.
@customElement('sl-find-person')
class FindPersonElement extends LitElement {
  static override styles = css`
    :host {
      display: inline-flex;
    }

    sl-person-search {
      width: min(280px, 40vw);
    }

    /* During the morph, the results of the field would squeeze with it.
       So the clip hides them. */
    sl-person-search[morphing] {
      overflow: hidden;
    }
  `;

  @property({ attribute: false }) persons = new Map<number, PersonRow>();

  @state() private open = false;

  // The current grow or shrink, so a reversal in the middle starts from the
  // current width. Also the width of the button, which is the start of the
  // grow.
  private morph: Animation | null = null;
  private closing = false;
  // Counts shows and hides, so a show can find a later show or hide.
  private turn = 0;
  private buttonWidth = 0;

  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener('keydown', this.onDocumentKeydown);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this.onDocumentKeydown);
  }

  // ⌘F opens the search in place of the find-in-page of the browser, which
  // cannot search the SVG of the chart. It closes an open corner popover. Under
  // a modal, it does nothing, because the modal needs an answer first.
  private readonly onDocumentKeydown = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
    if (e.key.toLowerCase() !== 'f') return;
    e.preventDefault();
    if (modalUp()) return;
    closeCornerPopovers();
    void this.show();
  };

  private search() {
    return this.renderRoot.querySelector('sl-person-search');
  }

  private async show() {
    if (this.open && !this.closing) return;
    const button = this.renderRoot.querySelector('sl-corner-button');
    if (button !== null) this.buttonWidth = button.offsetWidth;
    const from = this.search()?.offsetWidth ?? this.buttonWidth;
    // Reverses a shrink before the shrink can show the button again.
    this.morph?.cancel();
    const turn = ++this.turn;
    this.closing = false;
    this.open = true;
    await this.updateComplete;
    const search = this.search();
    if (search === null) return;
    await search.updateComplete;
    // A hide during the render has its own shrink, so this does nothing.
    if (turn !== this.turn) return;
    search.focusInput();
    void this.morphTo(search, from, search.offsetWidth);
  }

  private async hide(refocus: boolean) {
    if (!this.open || this.closing) return;
    const search = this.search();
    if (search !== null) {
      this.closing = true;
      this.turn++;
      const done = await this.morphTo(
        search,
        search.offsetWidth,
        this.buttonWidth
      );
      // A ⌘F in the middle opened it again.
      if (!done) return;
      this.closing = false;
    }
    this.open = false;
    if (!refocus) return;
    await this.updateComplete;
    this.renderRoot.querySelector('sl-corner-button')?.focus();
  }

  // Slides the width of the field between two widths. It resolves true at the
  // end, and false when another morph replaces it. After it, the CSS width of
  // the field applies.
  private async morphTo(search: HTMLElement, from: number, to: number) {
    // Callers read `from` before this call, because a cancel puts a morph back
    // to its start.
    this.morph?.cancel();
    this.morph = null;
    const slides = !reducedMotion() && from > 0 && from !== to;
    search.toggleAttribute('morphing', slides);
    if (!slides) return true;
    const morph = search.animate(
      [{ width: `${from}px` }, { width: `${to}px` }],
      { duration: MORPH_MS, easing: EASING, fill: 'forwards' }
    );
    this.morph = morph;
    const done = await morph.finished.then(() => true).catch(() => false);
    if (!done) return false;
    this.morph = null;
    search.toggleAttribute('morphing', false);
    // The end state stays only to cover the swap back to the button.
    if (this.closing) return true;
    morph.cancel();
    return true;
  }

  private readonly onPick = (e: PickEvent) => {
    void this.hide(false);
    this.dispatchEvent(new CustomEvent('pick', { detail: e.detail }));
  };

  // The search clears a query on Esc, and lets Esc through on an empty query.
  private readonly onKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    e.preventDefault();
    void this.hide(true);
  };

  // A move out of the window keeps the field and its text. A click or Tab at
  // another place on the page shows the button again.
  private readonly onFocusOut = (e: FocusEvent) => {
    if (!document.hasFocus()) return;
    const to = e.relatedTarget;
    if (to instanceof Node && this.renderRoot.contains(to)) return;
    void this.hide(false);
  };

  override render() {
    return this.open
      ? html`<sl-person-search
          .persons=${this.persons}
          @pick=${this.onPick}
          @keydown=${this.onKeydown}
          @focusout=${this.onFocusOut}
        ></sl-person-search>`
      : html`<sl-corner-button
          label="Find person"
          popup=""
          title="Find person (⌘F)"
          @click=${() => {
            void this.show();
          }}
        >
          ${SEARCH_ICON}
        </sl-corner-button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-find-person': FindPersonElement;
  }
}
