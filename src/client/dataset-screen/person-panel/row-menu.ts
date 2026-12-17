import { html, nothing } from 'lit';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { Ask } from '@/client/common/components/ask';
import type { MenuItem } from '@/client/common/components/context-menu';
import { Asking } from '@/client/common/data/asking';
import type { Point } from '@/client/common/ui/pan-zoom';

import '@/client/common/components/ask';
import '@/client/common/components/context-menu';

// Shift+F10 or the menu key opens the menu from the keyboard.
export function isMenuKey(e: KeyboardEvent) {
  return e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);
}

interface Shown<T> {
  row: T;
  at: Point;
  // With `deleting`, the menu asks before the delete.
  deleting: boolean;
}

// The menu of a row in a list of the person panel, and its question before a
// delete. The menu stays at its open location, so a scroll under it closes it.
// Its question stays. No open or close happens while the delete runs.
export class RowMenu<T> implements ReactiveController {
  private readonly asking: Asking;
  private shown: Shown<T> | null = null;

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this);
    this.asking = new Asking(host);
  }

  // The row of the open menu or question, else null.
  get row() {
    return this.shown?.row ?? null;
  }

  private set(shown: Shown<T> | null) {
    this.shown = shown;
    this.host.requestUpdate();
  }

  open(row: T, at: Point) {
    if (this.asking.busy) return;
    this.asking.forget();
    this.set({ row, at, deleting: false });
  }

  readonly close = () => {
    if (this.asking.busy) return;
    this.asking.forget();
    this.set(null);
  };

  // The Delete item of the menu calls this.
  readonly askDelete = () => {
    if (this.shown !== null) this.set({ ...this.shown, deleting: true });
  };

  private readonly onScroll = () => {
    if (this.shown !== null && !this.shown.deleting) this.close();
  };

  hostConnected() {
    window.addEventListener('scroll', this.onScroll, true);
  }

  hostDisconnected() {
    window.removeEventListener('scroll', this.onScroll, true);
  }

  private async delete(row: T, remove: (row: T) => Promise<unknown>) {
    const done = await this.asking.run(async () => {
      await remove(row);
    });
    if (done) this.set(null);
  }

  // `items` gives the items of the menu. `ask` gives the title and text of the
  // question before the delete. `remove` deletes the row.
  render(parts: {
    items: (row: T) => MenuItem[];
    ask: (row: T) => Pick<Ask, 'title' | 'text'>;
    remove: (row: T) => Promise<unknown>;
  }) {
    const { shown } = this;
    if (shown === null) return nothing;
    const { row } = shown;
    if (shown.deleting) {
      const ask: Ask = { ...parts.ask(row), step: 'Delete', tone: 'danger' };
      return html`<sl-ask
        .ask=${ask}
        .busy=${this.asking.busy ? 'Deleting…' : null}
        .refused=${this.asking.refused}
        @cancel=${this.close}
        @confirm=${() => {
          void this.delete(row, parts.remove);
        }}
      ></sl-ask>`;
    }
    return html`<sl-context-menu
      .items=${parts.items(row)}
      .at=${shown.at}
      @close=${() => {
        // The menu asks to close before its choice runs. Delete then asks its
        // question.
        queueMicrotask(() => {
          if (this.shown === shown) this.set(null);
        });
      }}
    ></sl-context-menu>`;
  }
}
