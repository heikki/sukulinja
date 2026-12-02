import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';

import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type { PhotoRow } from '@/common/types';

import { cornerListStyles } from '../corner-panel/list-styles';
import { peopleLine } from './helpers';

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

// Every Photo of the dataset as thumbnails, each with the number of its people.
// Photos with no link or Tag come first. A pick opens the Photo in the Photo
// viewer with no person, for a step through all of them. The list marks the
// shown Photo. _Add photos…_ under them picks pictures from disk. It adds them
// as Photos with no link, and opens the first in the Photo viewer for Tags.
// This is a tab of the corner panel, as the Church books are.
@customElement('sl-photos-list')
class PhotosListElement extends SignalWatcher(LitElement) {
  static override styles = [
    cornerListStyles,
    css`
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
        align-content: start;
        gap: 0.75rem 0.5rem;
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        /* Space for the ring of the shown Photo. The tiles stay as far
           under the tabs as the bar of the Volumes tab, and go down to the
           line of the foot. */
        margin: 0.1rem -0.25rem 0;
        padding: 0.25rem;
      }

      button.photo {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        padding: 0;
        border: 0;
        background: none;
        color: var(--muted);
        font-size: 0.8rem;
        text-align: left;
      }

      .thumb {
        aspect-ratio: 1;
        overflow: hidden;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--bg);
      }

      button.photo:hover .thumb {
        border-color: var(--accent);
      }

      button.photo.viewing .thumb {
        outline: 2px solid var(--accent);
        outline-offset: 1px;
      }

      .thumb img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      input[type='file'] {
        display: none;
      }

      p.refused {
        margin: 0.5rem 0;
        color: var(--danger);
        font-size: 0.85rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  override connectedCallback() {
    super.connectedCallback();
    this.state.photos.load();
  }

  private pick() {
    this.renderRoot
      .querySelector<HTMLInputElement>('input[type=file]')
      ?.click();
  }

  private async onPicked(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    const first = await this.state.photos.add(files);
    if (first !== null) this.state.chart.openPhoto(first, 'all');
  }

  // Add photos…, or the progress of the add, and the reasons for each failed
  // add.
  private renderAdd() {
    const photos = this.state.photos;
    const adding = photos.adding.get();
    const refused = photos.refused.get();
    return html`
      ${refused.map((why) => html`<p class="refused">${why}</p>`)}
      <div class="foot">
        <button
          class="toggle"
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
      </div>
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.gif,.webp,.heic,.heif"
        @change=${(e: Event) => {
          void this.onPicked(e);
        }}
      />
    `;
  }

  private renderPhoto(p: PhotoRow, shown: number | null) {
    const line = peopleLine(p.people.length);
    const viewing = p.id === shown;
    return html`<button
      class="photo ${viewing ? 'viewing' : ''}"
      aria-current=${viewing ? 'true' : 'false'}
      aria-label=${`Photo, ${line ?? 'no one'}`}
      @click=${() => {
        this.state.chart.openPhoto(p, 'all');
      }}
    >
      <span class="thumb">
        <img
          src=${this.state.api.photoThumbUrl(p.path)}
          alt=""
          draggable="false"
        />
      </span>
      ${line === null ? nothing : html`<span>${line}</span>`}
    </button>`;
  }

  private renderList() {
    const all = this.state.photos.all.get();
    if (all === null) return html`<p class="muted">Loading…</p>`;
    if (all === 'failed') {
      return html`<p class="muted">Couldn't reach the app.</p>`;
    }
    if (all.length === 0) {
      return html`<p class="muted">There are no photos here.</p>`;
    }
    const shown = this.state.photoViewer.opened.get()?.id ?? null;
    return html`<div class="grid">
      ${all.map((p) => this.renderPhoto(p, shown))}
    </div>`;
  }

  override render() {
    const failed = this.state.photos.all.get() === 'failed';
    return html`${this.renderList()} ${failed ? nothing : this.renderAdd()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photos-list': PhotosListElement;
  }
}
