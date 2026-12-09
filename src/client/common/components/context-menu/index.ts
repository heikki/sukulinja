import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { keepPointer } from '@/client/common/ui/keep-pointer';
import type { Point } from '@/client/common/ui/pan-zoom';

import { boxOf, keptInside, positionedIn } from './helpers';
import { contextMenuStyles } from './styles';

// It can have muted text next to its label: the relation to the Selected person
// before the label, and the years after it. `detail` gives the target of the
// item, muted below. Each line of it is a separate line. `hover` gets a call
// when the pointer or the focus comes onto the item, and when it goes.
export interface MenuItem {
  label: string;
  muted?: { before?: string; after?: string };
  detail?: string | string[];
  hover?: (on: boolean) => void;
  run: () => void;
}

// The menu of a right-click, drawn in the page in place of the WebKit menu.
//
// - It is at `at` in its positioned parent element, and stays inside it. It has
//   a `heading` when one is given.
// - With `alignRight`, `at` is its top-right corner, for a menu that opens from
//   the right edge of a button.
// - Presses on it stay on it, so they do not pan the content under it.
// - A choice, Esc or a press at any other place sends `close`. The menu sees
//   the press before other elements can stop it. A press on `opener` does not
//   send `close`, so the click of the opener can close the menu.
// - ↑/↓ move between the items. A step that needs a confirm asks with sl-ask.
// - It opens in the top layer, over everything in the window. So a menu in the
//   dock is not under the Scan or Photo viewer next to it.
@customElement('sl-context-menu')
class ContextMenuElement extends LitElement {
  static override styles = contextMenuStyles;

  @property({ attribute: false }) items: MenuItem[] = [];
  @property({ attribute: false }) heading: string | null = null;
  @property({ attribute: false }) at: Point = { x: 0, y: 0 };
  @property({ attribute: false }) alignRight = false;
  @property({ attribute: false }) opener: Element | null = null;

  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'menu');
    keepPointer(this);
    this.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('mousedown', this.onOutside, true);
    window.addEventListener('blur', this.close);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    for (const item of this.items) item.hover?.(false);
    window.removeEventListener('mousedown', this.onOutside, true);
    window.removeEventListener('blur', this.close);
  }

  // The reference of `at`, and the area that holds the menu: its positioned
  // parent element, or the window. The menu reads it before it moves to the top
  // layer. In the top layer, its position is relative to the window.
  private inside: Element | null = null;

  override firstUpdated() {
    this.inside = positionedIn(this);
    this.popover = 'manual';
    this.showPopover();
    this.style.position = 'fixed';
    this.buttons()[0]?.focus();
  }

  override updated() {
    const left = this.alignRight ? this.at.x - this.offsetWidth : this.at.x;
    const { x, y } = keptInside(this, boxOf(this.inside), {
      x: left,
      y: this.at.y
    });
    this.style.left = `${x}px`;
    this.style.top = `${y}px`;
  }

  private buttons() {
    return [...this.renderRoot.querySelectorAll('button')];
  }

  private readonly close = () => {
    this.dispatchEvent(new CustomEvent('close'));
  };

  private readonly onOutside = (e: MouseEvent) => {
    const path = e.composedPath();
    if (path.includes(this)) return;
    if (this.opener !== null && path.includes(this.opener)) return;
    this.close();
  };

  // The menu marks every key that it handles. Else the element under the menu
  // also acts on Esc and the arrows, and WKWebView sends the keys to macOS,
  // which beeps.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const buttons = this.buttons();
    const at = buttons.findIndex((b) => b === this.shadowRoot?.activeElement);
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const by = moves[e.key];
    if (e.key !== 'Escape' && by === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    if (by === undefined) {
      this.close();
      return;
    }
    const n = buttons.length;
    buttons[(at + by + n) % n]?.focus();
  };

  private choose(item: MenuItem) {
    this.close();
    item.run();
  }

  override render() {
    return html`
      ${
        this.heading === null
          ? nothing
          : html`<h3 role="presentation">${this.heading}</h3>`
      }
      ${this.items.map(
        (item) => html`
          <button
            role="menuitem"
            @click=${() => {
              this.choose(item);
            }}
            @mouseenter=${() => item.hover?.(true)}
            @mouseleave=${() => item.hover?.(false)}
            @focus=${() => item.hover?.(true)}
            @blur=${() => item.hover?.(false)}
          >
            ${
              item.muted?.before === undefined
                ? nothing
                : html`<span class="muted before">${item.muted.before}</span>`
            }${item.label}${
              item.muted?.after === undefined
                ? nothing
                : html`<span class="muted after">${item.muted.after}</span>`
            }${
              item.detail === undefined
                ? nothing
                : [item.detail]
                    .flat()
                    .map((d) => html`<span class="muted detail">${d}</span>`)
            }
          </button>
        `
      )}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-context-menu': ContextMenuElement;
  }
}
