import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { cornerListStyles } from '@/client/common/components/corner-panel/list-styles';
import { cornerToolStyles } from '@/client/common/components/corner-panel/tools';
import type { PhotoTexts } from '@/client/common/components/title-form';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { ALL_PHOTOS } from '@/client/common/state/photos';
import type { PhotoFilter } from '@/client/common/state/photos';
import { reducedMotion } from '@/client/common/ui/pan-zoom';
import type { PhotoRow } from '@/shared/types';

import { DragChoose } from './drag-choose';
import { chosenLine, peopleLine, photosSummary } from './helpers';
import { menuPhotos, photosHeading, renderPhotosMenu } from './menus';
import type { PhotosMenu } from './menus';
import { photosStyles } from './styles';

import '@/client/common/components/origin-form';
import '@/client/common/components/title-form';

// Asks for the Photos of the dataset when it opens. The browser gets and
// decodes their thumbnails. So the first open of the tab draws them
// immediately. Each thumbnail is a few kilobytes, in the cache of the browser.
export function preloadPhotos({ photos, api }: AppState) {
  void photos.loaded().then((rows) => {
    for (const p of rows ?? []) {
      const img = new Image();
      // After the requests of the app.
      img.fetchPriority = 'low';
      img.src = api.photoThumbUrl(p.path);
      void img.decode().catch(() => undefined);
    }
  });
}

// Photos with no link or Tag come first. A pick opens the Photo in the Photo
// viewer with no person, for a step through the shown Photos. The list marks
// the shown Photo and scrolls it into the view. This is a tab of the corner
// panel, with the same bar and foot as the Volumes and Reminders tabs.
//
// - The mode switch of the bar filters the Photos by their Origin (ADR-0044).
//   It shows all, those with no Origin, or those of one Origin. The Origin
//   button lists the Origins.
// - _Add photos…_ picks pictures from disk. A form then asks one Origin for all
//   of them. It starts with the Origin of the filter. The new Photos have no
//   link, and the first opens in the Photo viewer for Tags.
// - A thumbnail shows the number of people on its Photo. A hover on it shows
//   the title of the Photo (ADR-0045).
// - A right-click on a Photo opens its menu, with _Title…_ and _Origin…_.
//   _Title…_ is only for one Photo.
// - The foot counts the shown Photos. Its _Choose_ starts the Choose mode.
//   There a click chooses a Photo or takes it back. A drag over the list
//   chooses the Photos in its rectangle, too. A click on no Photo takes them
//   all back. _Done_ or Esc ends the mode. A right-click on a chosen
//   Photo opens the menu for all the chosen Photos.
function photoLabel(title: string | null, people: string | null) {
  return `${title ?? 'Photo'}, ${people ?? 'no one'}`;
}

@customElement('sl-photos')
class PhotosElement extends SignalWatcher(LitElement) {
  static override styles = [cornerListStyles, cornerToolStyles, photosStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  // The picked files that wait for their Origin, or the chosen Photos that
  // wait for theirs.
  @state() private naming: { files: File[] } | { photoIds: number[] } | null =
    null;

  @state() private menu: PhotosMenu | null = null;

  // The Photo whose title and description are in the form.
  @state() private titling: PhotoRow | null = null;

  private readonly drag = new DragChoose(this, () => this.state.photos);

  // The id of the shown Photo that the list last scrolled to. A new id
  // scrolls its thumbnail into the view.
  private scrolledTo: number | null = null;

  // A change of the width of the view can change the number of columns.
  private readonly resize = new ResizeObserver(() => {
    this.tellColumns();
  });

  override connectedCallback() {
    super.connectedCallback();
    this.scrolledTo = null;
    this.resize.observe(this);
    this.state.photos.load();
    this.addEventListener('keydown', this.onKey);
  }

  // Esc ends the Choose mode while the focus is in the view. An open menu or
  // form takes its own Esc first.
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.state.photos.selecting.get()) return;
    if (this.menu !== null || this.naming !== null || this.titling !== null) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    this.state.photos.select(false);
  };

  // A move out of the tab ends the Choose mode.
  override disconnectedCallback() {
    super.disconnectedCallback();
    this.state.photos.select(false);
    this.resize.disconnect();
    this.state.photoViewer.setColumns(null);
  }

  // The Photo viewer moves one row of the grid for ↑/↓.
  private tellColumns() {
    const grid = this.renderRoot.querySelector('.grid');
    const count =
      grid === null
        ? null
        : getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    this.state.photoViewer.setColumns(count);
  }

  // The list scrolls the thumbnail of the shown Photo into the view. It does
  // this at the open of the tab and at each change of the shown Photo. The
  // first scroll puts the thumbnail at the middle of the list immediately. A
  // later scroll is smooth, and it moves the list only by the smallest
  // distance.
  //
  // After each update, the view also tells the Photo viewer the number of
  // columns in the grid.
  override updated() {
    this.tellColumns();
    const id = this.state.photoViewer.opened.get()?.id ?? null;
    if (id === null || id === this.scrolledTo) return;
    const thumb = this.renderRoot.querySelector(
      `button.photo[data-id="${id}"]`
    );
    // The list can be still loading, or the filter can hide the Photo.
    if (thumb === null) return;
    const first = this.scrolledTo === null;
    thumb.scrollIntoView({
      block: first ? 'center' : 'nearest',
      behavior: first || reducedMotion() ? 'instant' : 'smooth'
    });
    this.scrolledTo = id;
  }

  private pick() {
    this.renderRoot
      .querySelector<HTMLInputElement>('input[type=file]')
      ?.click();
  }

  private onPicked(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (files.length > 0) this.naming = { files };
  }

  private async add(files: File[], origin: string | null) {
    const first = await this.state.photos.add(files, origin);
    if (first !== null) this.state.chart.openPhoto(first, 'all');
  }

  // The place of `el` under its bottom-left corner, relative to the view.
  private under(el: Element) {
    const at = el.getBoundingClientRect();
    const box = this.getBoundingClientRect();
    return { x: at.left - box.left, y: at.bottom - box.top + 4 };
  }

  // All | No origin | the Origin button. The Origin button shows the title of
  // the Origin of the filter, and opens the list of the Origins.
  private renderFilter() {
    const { photos } = this.state;
    const filter = photos.filter.get();
    const titles = photos.origins.get();
    const of = 'origin' in filter ? filter.origin : undefined;
    function pressed(on: boolean) {
      return on ? 'true' : 'false';
    }
    function pick(to: PhotoFilter) {
      return () => {
        photos.setFilter(to);
      };
    }
    return html`<div class="modes" role="group" aria-label="Photos shown">
      <button
        aria-pressed=${pressed(of === undefined)}
        @click=${pick(ALL_PHOTOS)}
      >
        All
      </button>
      <button
        aria-pressed=${pressed(of === null)}
        @click=${pick({ origin: null })}
      >
        No origin
      </button>
      <button
        class="origin"
        aria-pressed=${pressed(typeof of === 'string')}
        aria-haspopup="menu"
        title=${typeof of === 'string' ? of : nothing}
        ?disabled=${titles.length === 0}
        @click=${(e: Event) => {
          this.menu = {
            origins: true,
            at: this.under(e.currentTarget as Element)
          };
        }}
      >
        ${typeof of === 'string' ? of : 'Origin'} ▾
      </button>
    </div>`;
  }

  private renderBar() {
    const { photos } = this.state;
    const adding = photos.adding.get();
    return html`<div class="bar">
      ${this.renderFilter()}
      <button
        class="add"
        ?disabled=${adding !== null}
        @click=${() => {
          photos.dismiss();
          this.pick();
        }}
      >
        ${
          adding === null
            ? 'Add photos…'
            : `Adding ${Math.min(adding.done + 1, adding.of)} of ${adding.of}…`
        }
      </button>
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.gif,.webp,.heic,.heif"
        @change=${(e: Event) => {
          this.onPicked(e);
        }}
      />
    </div>`;
  }

  // The count of the shown Photos and _Choose_, or in the Choose mode, the
  // count of the chosen Photos and _Done_.
  private renderFootActs(rows: PhotoRow[]) {
    const { photos } = this.state;
    if (!photos.selecting.get()) {
      return html`<p>${photosSummary(rows)}</p>
        <button
          class="link"
          @click=${() => {
            photos.select(true);
          }}
        >
          Choose
        </button>`;
    }
    const chosen = photos.chosen.get();
    return html`<p>${chosenLine(chosen.size)}</p>
      <button
        class="link"
        @click=${() => {
          photos.select(false);
        }}
      >
        Done
      </button>`;
  }

  // The Origin of the filter, for new Photos.
  private filterOrigin() {
    const filter = this.state.photos.filter.get();
    return 'origin' in filter ? (filter.origin ?? '') : '';
  }

  // The same Origin of all the chosen Photos, else an empty field.
  private chosenOrigin(photoIds: number[]) {
    const all = this.state.photos.all.get();
    if (!Array.isArray(all)) return '';
    const ids = new Set(photoIds);
    const origins = new Set(
      all.filter((p) => ids.has(p.id)).map((p) => p.origin)
    );
    return origins.size === 1 ? ([...origins][0] ?? '') : '';
  }

  private photoOf(photoId: number) {
    const all = this.state.photos.all.get();
    return Array.isArray(all) ? all.find((p) => p.id === photoId) : undefined;
  }

  private renderTitling() {
    const photo = this.titling;
    if (photo === null) return nothing;
    return html`<sl-title-form
      .texts=${{ title: photo.title, description: photo.description }}
      .write=${async (texts: PhotoTexts) => {
        const row = await this.state.photos.describe(photo.id, texts);
        this.state.photoViewer.changed([row]);
      }}
      @closed=${() => {
        this.titling = null;
      }}
    ></sl-title-form>`;
  }

  private renderNaming() {
    const { naming } = this;
    if (naming === null) return nothing;
    const { photos } = this.state;
    const done = () => {
      this.naming = null;
    };
    if ('files' in naming) {
      const n = naming.files.length;
      return html`<sl-origin-form
        heading=${
          n === 1 ? 'Origin of the new photo' : `Origin of ${n} new photos`
        }
        step="Add"
        .origin=${this.filterOrigin()}
        .origins=${photos.origins.get()}
        .write=${(origin: string | null) => {
          void this.add(naming.files, origin);
          return Promise.resolve();
        }}
        @closed=${done}
      ></sl-origin-form>`;
    }
    const n = naming.photoIds.length;
    return html`<sl-origin-form
      heading=${n === 1 ? 'Origin of the photo' : `Origin of ${n} photos`}
      .origin=${this.chosenOrigin(naming.photoIds)}
      .origins=${photos.origins.get()}
      .write=${async (origin: string | null) => {
        const rows = await photos.setOrigin(naming.photoIds, origin);
        this.state.photoViewer.changed(rows);
        photos.select(false);
      }}
      @closed=${done}
    ></sl-origin-form>`;
  }

  private openMenu(photoId: number, choosing: boolean, e: MouseEvent) {
    e.preventDefault();
    const box = this.getBoundingClientRect();
    this.menu = {
      photos: menuPhotos(photoId, choosing, this.state.photos.chosen.get()),
      at: { x: e.clientX - box.left, y: e.clientY - box.top }
    };
  }

  private renderMenu() {
    const { menu } = this;
    if (menu === null) return nothing;
    const close = () => {
      this.menu = null;
    };
    const { photos } = this.state;
    function run(act: () => void) {
      return () => {
        close();
        act();
      };
    }
    if ('origins' in menu) {
      const items = photos.origins.get().map((title) => ({
        label: title,
        run: run(() => {
          photos.setFilter({ origin: title });
        })
      }));
      return renderPhotosMenu(menu, items, null, close);
    }
    const ids = menu.photos;
    const one = ids.length === 1 ? this.photoOf(ids[0]!) : undefined;
    const title =
      one === undefined
        ? []
        : [
            {
              label: 'Title…',
              run: run(() => {
                this.titling = one;
              })
            }
          ];
    const items = [
      ...title,
      {
        label: 'Origin…',
        run: run(() => {
          this.naming = { photoIds: ids };
        })
      }
    ];
    return renderPhotosMenu(menu, items, photosHeading(ids.length), close);
  }

  private renderPhoto(p: PhotoRow, shown: number | null, choosing: boolean) {
    const line = peopleLine(p.people.length);
    const viewing = !choosing && p.id === shown;
    const chosen = choosing && this.state.photos.chosen.get().has(p.id);
    return html`<button
      class="photo ${viewing ? 'viewing' : ''}"
      aria-current=${viewing ? 'true' : 'false'}
      aria-pressed=${choosing ? String(chosen) : nothing}
      aria-label=${photoLabel(p.title, line)}
      title=${p.title ?? ''}
      data-id=${p.id}
      @click=${() => {
        if (this.drag.dragged) {
          this.drag.dragged = false;
          return;
        }
        if (choosing) this.state.photos.choose(p.id);
        else this.state.chart.openPhoto(p, 'all');
      }}
      @contextmenu=${(e: MouseEvent) => {
        this.openMenu(p.id, choosing, e);
      }}
    >
      <span class="thumb">
        <img
          src=${this.state.api.photoThumbUrl(p.path)}
          alt=""
          draggable="false"
        />
        ${
          choosing
            ? html`<span class="check" aria-hidden="true"
                >${chosen ? '✓' : nothing}</span
              >`
            : nothing
        }
      </span>
      ${line === null ? nothing : html`<span>${line}</span>`}
    </button>`;
  }

  private renderList() {
    const { photos } = this.state;
    const all = photos.all.get();
    if (all === null) return html`<p class="muted">Loading…</p>`;
    if (all === 'failed') {
      return html`<p class="muted">Couldn't reach the app.</p>`;
    }
    if (all.length === 0) {
      return html`<p class="muted">There are no photos here.</p>`;
    }
    const rows = photos.shown();
    if (rows.length === 0) {
      const filter = photos.filter.get();
      const none = 'origin' in filter && filter.origin === null;
      return html`<p class="muted">
        ${none ? 'Every photo has an origin.' : 'No photos have this origin.'}
      </p>`;
    }
    const shown = this.state.photoViewer.opened.get()?.id ?? null;
    const choosing = photos.selecting.get();
    if (!choosing) {
      return html`<div class="grid">
        ${rows.map((p) => this.renderPhoto(p, shown, false))}
      </div>`;
    }
    return html`<div
      class="grid choosing"
      @pointerdown=${this.drag.on.pointerdown}
      @pointermove=${this.drag.on.pointermove}
      @pointerup=${this.drag.on.pointerup}
      @pointercancel=${this.drag.on.pointercancel}
    >
      ${rows.map((p) => this.renderPhoto(p, shown, true))}
      ${this.drag.renderLasso()}
    </div>`;
  }

  private renderFoot() {
    const { photos } = this.state;
    const rows = photos.shown();
    return html`
      ${photos.refused.get().map((why) => html`<p class="refused">${why}</p>`)}
      ${
        rows.length === 0 && !photos.selecting.get()
          ? nothing
          : html`<div class="foot">${this.renderFootActs(rows)}</div>`
      }
    `;
  }

  override render() {
    const failed = this.state.photos.all.get() === 'failed';
    if (failed) return this.renderList();
    return html`${this.renderBar()} ${this.renderList()} ${this.renderFoot()}
    ${this.renderNaming()} ${this.renderTitling()} ${this.renderMenu()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photos': PhotosElement;
  }
}
