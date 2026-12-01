import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import type { Point } from '@/client/pan-zoom';

import { boxOf, keptInside, positionedIn } from './helpers';
import { contextMenuStyles } from './styles';

// One thing the menu offers, with muted text beside its label when it has
// some: who someone is to the Selected person before, their years after;
// and with `detail`, what it acts on, muted below. Each of its lines is a
// line of its own.
// `hover` hears when it's pointed at or focused, and when that ends.
export interface MenuItem {
  label: string;
  muted?: { before?: string; after?: string };
  detail?: string | string[];
  hover?: (on: boolean) => void;
  run: () => void;
}

function stop(e: Event) {
  e.stopPropagation();
}

// What a right-click offers, drawn in the page in place of WebKit's own
// menu, at `at` in the element it's positioned in and kept inside it, under
// its `heading` when it has one; with `alignRight`, `at` is its top-right
// corner, for a menu dropping from a button's right edge. Presses on it stay on it, so they don't pan
// what's under it. A choice, Esc or a press anywhere else asks to `close`.
// ↑/↓ move between the items; a step it asks first asks with sl-ask.
// It opens in the top layer, over everything in the window: a menu in the
// dock isn't left under the Scan or Photo viewer beside it.
@customElement('sl-context-menu')
class ContextMenuElement extends LitElement {
  static override styles = contextMenuStyles;

  @property({ attribute: false }) items: MenuItem[] = [];
  @property({ attribute: false }) heading: string | null = null;
  @property({ attribute: false }) at: Point = { x: 0, y: 0 };
  @property({ attribute: false }) alignRight = false;

  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'menu');
    for (const type of ['mousedown', 'wheel', 'dblclick', 'contextmenu']) {
      this.addEventListener(type, stop);
    }
    this.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('mousedown', this.onOutside);
    window.addEventListener('blur', this.close);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    for (const item of this.items) item.hover?.(false);
    window.removeEventListener('mousedown', this.onOutside);
    window.removeEventListener('blur', this.close);
  }

  // What `at` is measured from and the menu is kept inside: the element it's
  // positioned in, or the window; read before it leaves for the top layer,
  // where it's positioned in the window.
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
    if (!e.composedPath().includes(this)) this.close();
  };

  // Every key handled is marked so, or what's under the menu acts on Esc and
  // the arrows too, and WKWebView hands them on to macOS, which beeps.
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
