import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { visionModel } from '@/client/assistant-choices';
import { assistantOn } from '@/client/assistant-flag';
import type { Point } from '@/client/pan-zoom';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import { CLAUDE_MODELS } from '@/common/assistant-choices';
import type { VolumesRow } from '@/common/types';

import { formatBytes } from '../settings/helpers';
import { citedOf, listSummary, matches } from './helpers';
import type { DownloadAction } from './helpers';
import { renderLeaveDialog } from './leave-dialog';
import { clearAsk, renderPagesMenu, surveyAsk } from './pages-menu';
import type { PagesActions, PagesMenu } from './pages-menu';
import type { BookListEvent, VolumeOpen } from './picker';
import { renderActs } from './row-acts';
import type { RowActions } from './row-acts';
import {
  bookTableStyles,
  pinUnderHead,
  renderBookTable,
  renderRefused,
  revealShown
} from './table';

import './picker';

export type VolumeOpenEvent = CustomEvent<VolumeOpen>;

// The reason for no table, at the place of the table.
function renderEmpty(why: string) {
  return html`<div class="table"><p class="empty">${why}</p></div>`;
}

// The Volumes tab of the corner panel. It shows one table by archive.
//
// - _This tree_ shows the Book list of the dataset. _All trees_ shows the Book
//   lists of every dataset and every other Volume on this computer. The choice
//   shows only when the two are different.
// - Each Volume shows the number of Citations that link into it (of every
//   dataset under _All trees_), its page numbers and its downloaded part.
// - A right-click on its row opens the menu of its page numbers.
// - Its buttons start or stop its download. An Offloaded Volume comes back
//   first. A complete Volume can go to an attached offload folder.
// - A trash button removes all of it, from disk and from the folder, after a
//   question. When nothing is left, a Volume with no Citations that a person
//   added by hand leaves the list.
// - Typing filters the table by a year in the range of a Volume, or by words in
//   it.
// - A click on a row opens it (`open-volume`). The Volume of the Scan viewer is
//   marked.
// - _Add volumes…_ opens the Volume picker. Its Volumes join the Book list.
// - A move out of the tab stops the requests.
//
// The Volumes state of the dataset (state/volumes.ts) holds the data and
// actions of the tab, and lives longer than the tab.

@customElement('sl-volumes-list')
class VolumesListElement extends SignalWatcher(LitElement) {
  static override styles = [
    bookTableStyles,
    css`
      :host {
        position: relative;
        display: flex;
        flex: 1;
        min-height: 0;
        flex-direction: column;
      }

      /* This tree and All trees, side by side in one frame. */
      .modes {
        flex: none;
        display: flex;
        padding: 2px;
        border: 1px solid var(--border);
        border-radius: 8px;
      }

      .modes button {
        padding: 0.2rem 0.65rem;
        border: 0;
        border-radius: 6px;
        background: none;
        color: var(--muted);
        font: inherit;
        font-size: 0.85rem;
        cursor: pointer;
      }

      .modes button[aria-pressed='true'] {
        background: var(--border);
        color: var(--fg);
      }

      p.empty {
        margin: 0.75rem 0 0;
        color: var(--muted);
        font-size: 0.85rem;
      }

      .foot .summary {
        flex: 1;
        margin: 0;
      }

      /* On one line with the summary: its text, then the meter. */
      .cache {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        color: var(--muted);
        font-size: 0.8rem;
        white-space: nowrap;
      }

      .meter {
        width: 5rem;
        height: 4px;
        border-radius: 2px;
        background: color-mix(in srgb, var(--fg) 10%, transparent);
        overflow: hidden;
      }

      .meter span {
        display: block;
        height: 100%;
        background: var(--accent);
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private filter = '';

  // True when the Volume picker is open.
  @state() private picking = false;

  // The menu of the page numbers of a Volume, or its question, while open.
  @state() private pagesMenu: PagesMenu | null = null;

  // The Volume with a removal that waits for a confirm.
  @state() private confirming: VolumesRow | null = null;

  // The shown Volume of the last scroll. So the tab scrolls to it one time at
  // its open, and again only when another Volume shows.
  private revealed: string | null = null;

  override connectedCallback() {
    super.connectedCallback();
    this.revealed = null;
    void this.state.volumes.open();
  }

  override updated() {
    pinUnderHead(this.shadowRoot);
    const shown = this.shownId();
    if (shown !== this.revealed && revealShown(this.shadowRoot)) {
      this.revealed = shown;
    }
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.state.volumes.close();
  }

  private get view() {
    return this.state.volumes.view.get();
  }

  private shownId() {
    return this.state.viewer.volume.get()?.id ?? null;
  }

  // The menu of the row at the right-click location: the menu of its page
  // numbers.
  private readonly openMenu = (book: VolumesRow, e: MouseEvent) => {
    e.preventDefault();
    if (this.state.volumes.busy.get()) return;
    const box = this.getBoundingClientRect();
    this.pagesMenu = {
      book,
      at: { x: e.clientX - box.left, y: e.clientY - box.top }
    };
  };

  // It asks first when it removes pages. A survey that removes no pages does
  // not ask.
  private async askPages(
    book: VolumesRow,
    at: Point,
    what: 'survey' | 'clear'
  ) {
    const { volumes } = this.state;
    function run() {
      void (what === 'survey'
        ? volumes.surveyPages(book, visionModel.get())
        : volumes.clearPages(book));
    }
    const { byHand, pinned } = await volumes.pageCounts(book).catch(() => ({
      byHand: 0,
      pinned: 0
    }));
    if (what === 'survey' && byHand === 0) {
      run();
      return;
    }
    // Another menu opened during the count, so that menu stays.
    if (this.pagesMenu !== null) return;
    this.pagesMenu = {
      book,
      at,
      ask: {
        run,
        ask:
          what === 'survey'
            ? {
                title: 'Survey page numbers?',
                text: surveyAsk(byHand),
                step: 'Survey',
                tone: 'danger'
              }
            : {
                title: 'Clear page numbers?',
                text: clearAsk(pinned),
                step: 'Clear',
                tone: 'danger'
              }
      }
    };
  }

  private pagesActions(): PagesActions {
    const model = visionModel.get();
    return {
      model: assistantOn.get()
        ? (CLAUDE_MODELS.find((m) => m.id === model)?.label ?? model)
        : null,
      mark: (book, as) => {
        void this.state.volumes.markPages(book, as);
      },
      survey: (book, at) => {
        void this.askPages(book, at, 'survey');
      },
      clear: (book, at) => {
        void this.askPages(book, at, 'clear');
      }
    };
  }

  private readonly does: Omit<RowActions, 'busy' | 'frees'> = {
    askFrees: (book) => {
      void this.state.volumes.askFrees(book.id);
    },
    download: (book, action: DownloadAction) => {
      const { volumes } = this.state;
      void (action === 'start'
        ? volumes.startDownload(book.id)
        : volumes.stopDownload(book.id));
    },
    // Immediately, because nothing goes permanently.
    offload: (book) => {
      void this.state.volumes.offload(book.id);
    },
    remove: (book) => {
      this.confirming = book;
    },
    unlist: (book) => {
      void this.state.volumes.unlist(book.id);
    }
  };

  // Removes all of it from the disk and from the offload folder.
  private async removeVolume(book: VolumesRow) {
    this.confirming = null;
    await this.state.volumes.remove(book.id);
  }

  // The picker changed the Book list, so the tab asks for the view again.
  private readonly onListed = (_: BookListEvent) => {
    void this.state.volumes.load();
  };

  private open(volumeId: string, label: string) {
    this.dispatchEvent(
      new CustomEvent('open-volume', { detail: { volumeId, label } })
    );
  }

  // The view after its load.
  private loaded() {
    return typeof this.view === 'object' ? this.view : null;
  }

  // The filter to the Book list. It shows when the other datasets or this
  // computer have more Volumes, or also cite its Volumes.
  private offered() {
    return (
      this.loaded()?.rows.some((r) => !r.onList || r.citedAll !== r.cited) ??
      false
    );
  }

  // The switch also shows during the load of the view, so the bar does not move
  // when the view comes. It goes only when the view has no more Volumes.
  private renderModes() {
    if (this.view !== null && !this.offered()) return nothing;
    const waiting = this.view === null;
    const treeOnly = this.state.volumes.treeOnly.get();
    const modes = [
      { label: 'This tree', treeOnly: true },
      { label: 'All trees', treeOnly: false }
    ];
    return html`<div class="modes" role="group" aria-label="Volumes shown">
      ${modes.map(
        (m) =>
          html`<button
            aria-pressed=${treeOnly === m.treeOnly ? 'true' : 'false'}
            ?disabled=${waiting}
            @click=${() => {
              this.state.volumes.setTreeOnly(m.treeOnly);
            }}
          >
            ${m.label}
          </button>`
      )}
    </div>`;
  }

  private renderCache() {
    const storage = this.loaded()?.storage;
    if (storage === undefined) return html`<span class="cache"></span>`;
    const pct = Math.min(100, (storage.used / storage.cap) * 100);
    return html`<span class="cache">
      Storage ${formatBytes(storage.used)} of ${formatBytes(storage.cap)}
      <span class="meter"><span style="width: ${pct}%"></span></span>
    </span>`;
  }

  // The Volumes of the Book list. Unless `treeOnly`, it adds the Volumes of
  // every other dataset and every other Volume on this computer. Or it gives
  // the reason for no Volumes.
  private rows(treeOnly: boolean): VolumesRow[] | string {
    const { view } = this;
    if (view === null) return 'Loading…';
    if (view === 'failed') return "The volumes couldn't be had from the app.";
    const rows = view.rows.filter((r) => !treeOnly || r.onList);
    if (rows.length > 0) return rows;
    if (!view.listed) {
      return "Astia couldn't be reached, and the volumes here aren't known yet.";
    }
    return 'No sources here cite a Volume yet. Add volumes to look through.';
  }

  private renderBody(
    rows: VolumesRow[] | string,
    shown: VolumesRow[],
    everyTree: boolean
  ) {
    if (typeof rows === 'string') return renderEmpty(rows);
    if (shown.length === 0) {
      return renderEmpty(`No volume matches “${this.filter.trim()}”.`);
    }
    return renderBookTable({
      books: shown,
      everyTree,
      shown: this.shownId(),
      acts: (b) =>
        renderActs(b, {
          ...this.does,
          busy: this.state.volumes.busy.get(),
          frees: this.state.volumes.frees.get()
        }),
      open: (b) => {
        this.open(b.id, b.label);
      },
      menu: this.openMenu
    });
  }

  // The rows of the table, and the fill of Storage.
  private renderFoot(shown: VolumesRow[], everyTree: boolean) {
    if (shown.length === 0) return nothing;
    const books = shown.map((b) => ({ ...b, cited: citedOf(b, everyTree) }));
    return html`<div class="foot">
      <p class="summary">${listSummary(books)}</p>
      ${this.renderCache()}
    </div>`;
  }

  override render() {
    const offered = this.offered();
    const treeOnly = !offered || this.state.volumes.treeOnly.get();
    const rows = this.rows(treeOnly);
    const shown =
      typeof rows === 'string'
        ? []
        : rows.filter((b) => matches(b, this.filter));
    return html`
      <div class="bar">
        ${this.renderModes()}
        <input
          aria-label="Filter volumes"
          placeholder="Filter by year or name"
          .value=${this.filter}
          @input=${(e: InputEvent) => {
            this.filter = (e.target as HTMLInputElement).value;
          }}
        />
        <button
          class="add"
          @click=${() => {
            this.picking = true;
          }}
        >
          Add volumes…
        </button>
      </div>
      ${this.renderBody(rows, shown, !treeOnly)}
      ${this.renderFoot(shown, !treeOnly)}
      ${renderRefused(this.state.volumes.refused.get())} ${this.renderConfirm()}
      ${renderPagesMenu(this.pagesMenu, this.pagesActions(), () => {
        this.pagesMenu = null;
      })}
      ${this.renderPicker()}
    `;
  }

  // The question before the Images of a Volume leave this computer.
  private renderConfirm() {
    const { confirming } = this;
    if (confirming === null) return nothing;
    return renderLeaveDialog({
      book: confirming,
      confirm: () => {
        void this.removeVolume(confirming);
      },
      cancel: () => {
        this.confirming = null;
      }
    });
  }

  private renderPicker() {
    if (!this.picking) return nothing;
    return html`<sl-volume-picker
      @book-listed=${this.onListed}
      @open-volume=${(e: CustomEvent<VolumeOpen>) => {
        this.picking = false;
        this.open(e.detail.volumeId, e.detail.label);
      }}
      @close=${() => {
        this.picking = false;
      }}
    ></sl-volume-picker>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-volumes-list': VolumesListElement;
  }
}
