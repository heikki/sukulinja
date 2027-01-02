import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { PictureStage } from '@/client/common/components/box-stage/stage';
import {
  controlStyles,
  viewerStyles
} from '@/client/common/components/box-stage/styles';
import { appState, busy } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { PhotoMove } from '@/client/common/state/photos/viewer';
import { ViewerMemory } from '@/client/common/state/viewer-memory';
import { targetOf } from '@/client/common/ui/event-target';
import type { Viewport } from '@/client/common/ui/pan-zoom';
import {
  PictureDrop,
  pictureDropStyles
} from '@/client/common/ui/picture-drop';
import { moveOf } from '@/client/common/ui/step-keys';
import { gedcomDate } from '@/shared/dates';
import type { Box, PhotoRow } from '@/shared/types';

import { photoBoxes } from './photo-boxes';

import '@/client/common/components/box-stage/boxes';
import '@/client/common/components/box-stage/close';
import '@/client/common/components/box-stage/toolbar';
import './edit';
import './layer';
import './people';

// The keys that move one row of the grid of the Photos.
const ROWS: Record<string, PhotoMove> = {
  ArrowUp: 'up',
  ArrowDown: 'down'
};

function typing(e: KeyboardEvent) {
  const on = e.composedPath()[0];
  return (
    on instanceof HTMLInputElement ||
    on instanceof HTMLTextAreaElement ||
    (on instanceof HTMLElement && on.isContentEditable)
  );
}

// The Photo viewer. It shows a Photo of the Selected person, or a Photo from
// the Photos view, over the chart. It pans and zooms as the Scan viewer does.
//
// - The Box of the Selected person shows while the pointer is off the Photo.
//   On the Photo, a Box shows only during a hover of the Box. So the Photo can
//   show without Boxes. A hover on the row of a person also shows their Box.
// - Each Box and row goes to its person.
// - A right-click adds a Tag there, moves or removes a Tag (ADR-0017), or
//   deletes the Photo.
// - A drop of a picture replaces the Photo with it as a new version (ADR-0048).
// - ←/→ step through the Photos, with Shift for ten at a time. Home/End
//   (Fn+←/→) go to the first and the last Photo, as in the Scan viewer.
// - ↑/↓ move one row of the grid of the Photos, in the Photos view or in the
//   person panel.
// - Esc drops a pending Tag. Else it closes the viewer, as its × does.
@customElement('sl-photo-viewer')
class PhotoViewerElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    viewerStyles,
    pictureDropStyles,
    css`
      sl-stage-boxes {
        --box-color: var(--accent);
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private shown: PhotoRow | null = null;
  // The file that the stage shows: the file of the Photo, or its new version.
  private shownPath: string | null = null;
  @state() private size: Viewport | null = null;
  @state() private failed = false;
  @state() private hovered: string | null = null;
  @state() private onStage = false;
  private focusing = false;

  private readonly stage = new PictureStage(this, {
    stage: () => this.renderRoot.querySelector('.stage'),
    size: () => this.size,
    footRoom: () => 0,
    // A small Photo fills the stage, as a scan does.
    maxFit: Infinity
  });

  private readonly dropped = new PictureDrop(
    this,
    () =>
      this.photo !== null &&
      !this.state.photos.viewing.get() &&
      !busy(this.state.photoViewer.mode.get()),
    (files) => {
      this.renderRoot.querySelector('sl-photo-layer')?.closeMenu();
      void this.state.photoViewer.replaceWith(files);
    }
  );

  // A separate region, with the focus at its open. Its keys work while it is
  // open, with the focus at any place.
  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'region');
    this.setAttribute('aria-label', 'Photo viewer');
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    window.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('pointerover', this.onPointerOver);
    this.addEventListener('pointerleave', this.onPointerLeave);
  }

  // Each move of the pointer onto a new element tells if it is in the stage.
  private readonly onPointerOver = (e: PointerEvent) => {
    this.onStage = e
      .composedPath()
      .some((t) => t instanceof HTMLElement && t.classList.contains('stage'));
  };

  private readonly onPointerLeave = () => {
    this.onStage = false;
  };

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private get photo() {
    return this.state.photoViewer.opened.get();
  }

  // Another Photo loads from an empty state. Photos have different shapes, so
  // each gets a new fit.
  override willUpdate() {
    const { photo } = this;
    const path = this.newVersion?.path ?? photo?.path ?? null;
    if (photo?.id === this.shown?.id) {
      this.shown = photo;
      // A new version has another size, so it gets a new fit.
      if (path !== this.shownPath) {
        this.shownPath = path;
        this.size = null;
        this.failed = false;
        this.stage.placeView(null);
      }
      return;
    }
    this.focusing = this.shown === null;
    this.shown = photo;
    this.shownPath = path;
    this.size = null;
    this.failed = false;
    this.hovered = null;
    this.stage.placeView(null);
  }

  override updated() {
    // The app keeps this for the next open of the dataset.
    ViewerMemory.viewerMoved(this.state);
    if (!this.focusing) return;
    this.focusing = false;
    this.focus({ preventScroll: true });
  }

  private readonly onLoad = (e: Event) => {
    const img = targetOf(e, HTMLImageElement);
    this.size = { width: img.naturalWidth, height: img.naturalHeight };
    // The fit comes after the stage has its size.
    void this.updateComplete.then(() => {
      this.stage.placeView({ fit: true, rescale: 1 });
    });
  };

  private readonly onError = () => {
    this.failed = true;
  };

  // The viewer marks every key that it handles. Else WKWebView sends it to
  // macOS, which beeps. A menu or a corner popover over the viewer gets Esc
  // first and stops it.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const viewer = this.state.photoViewer;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.editing) viewer.cancel();
      else viewer.close();
      return;
    }
    const move = moveOf(e) ?? ROWS[e.key] ?? null;
    if (move === null || typing(e)) return;
    e.preventDefault();
    this.state.photoViewer.step(move);
  };

  // The form of the details is a modal, so the Photo behind it stays as it was.
  private get editing() {
    const mode = this.state.photoViewer.mode.get();
    return mode !== null && mode.kind !== 'describing';
  }

  // The match of a new version that waits for the person (ADR-0048).
  private get newVersion() {
    const mode = this.state.photoViewer.mode.get();
    return mode?.kind === 'version' && 'match' in mode.version
      ? mode.version.match
      : null;
  }

  // The hover of a Box or a row comes first. Else the Box of the Selected
  // person shows while the pointer is off the Photo.
  private get shownKey() {
    if (this.hovered !== null) return this.hovered;
    const id = this.state.selected.id.get();
    return this.onStage || id === null ? null : String(id);
  }

  private readonly onHover = (e: CustomEvent<string | null>) => {
    this.hovered = e.detail;
  };

  private readonly onPick = (e: CustomEvent<string>) => {
    this.state.chart.select(Number(e.detail));
  };

  // The menu of the Photo in place of the WebKit menu, on the Box of the
  // right-click, if any.
  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    this.stage.stopMomentum();
    const path = e.composedPath();
    const on = path.find(
      (t): t is HTMLElement =>
        t instanceof HTMLElement && t.dataset.key !== undefined
    );
    const pending = path.some(
      (t) =>
        t instanceof HTMLElement &&
        t.dataset.own === 'true' &&
        t.dataset.key === undefined
    );
    const at = this.stage.toStage({ x: e.clientX, y: e.clientY });
    this.renderRoot
      .querySelector('sl-photo-layer')
      ?.openMenu(at, { pending, key: on?.dataset.key ?? null });
  };

  private heading(photo: PhotoRow) {
    const photos = this.state.photoViewer.among();
    const at = photos.findIndex((p) => p.id === photo.id);
    return at === -1 || photos.length < 2
      ? 'Photo'
      : `Photo ${at + 1} of ${photos.length}`;
  }

  private renderNote() {
    if (this.failed) {
      return html`<div class="note"><span>Photo unavailable</span></div>`;
    }
    if (this.size !== null) return nothing;
    return html`<div class="note">
      <span class="loading later">Loading photo…</span>
    </div>`;
  }

  private boxes(photo: PhotoRow) {
    const mode = this.state.photoViewer.mode.get();
    const selected = this.editing ? this.state.selected.id.get() : null;
    // The Boxes of a new version show where the replace puts them.
    const people = this.newVersion?.people ?? photo.people;
    return photoBoxes(people, selected, {
      pending: mode?.kind === 'tagging' ? mode.tag.personId : null,
      removing: mode?.kind === 'removing' ? mode.personId : null
    });
  }

  private renderEdit() {
    // A removal and a delete ask in the layer, not in the bar.
    const kind = this.state.photoViewer.mode.get()?.kind;
    const bar = kind === 'tagging' || kind === 'refused' || kind === 'version';
    return bar ? html`<sl-photo-edit></sl-photo-edit>` : nothing;
  }

  private renderStage(photo: PhotoRow) {
    const { view } = this.stage;
    const at =
      view === null
        ? ''
        : `transform: translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.scale})`;
    return this.stage.render(
      this.onContextMenu,
      html`
        <img
          class=${view === null ? 'hidden' : ''}
          src=${this.state.api.mediaUrl(this.newVersion?.path ?? photo.path)}
          alt="Photo"
          draggable="false"
          style=${at}
          @load=${this.onLoad}
          @error=${this.onError}
        />
        ${
          view === null
            ? nothing
            : html`<sl-stage-boxes
                live
                .boxes=${this.boxes(photo)}
                .view=${view}
                .hovered=${this.shownKey}
                @box-hover=${this.onHover}
                @box-pick=${this.onPick}
              ></sl-stage-boxes>`
        }
        ${this.renderNote()}
        <sl-viewer-close
          @close=${() => {
            this.state.photoViewer.close();
          }}
        ></sl-viewer-close>
        <sl-photo-layer
          .photo=${photo}
          .view=${view}
          .size=${view === null ? null : this.size}
        ></sl-photo-layer>
        ${this.renderEdit()}
        ${this.dropped.renderHint('Drop to replace with a new version')}
      `
    );
  }

  override render() {
    const { photo } = this;
    if (photo === null) return nothing;
    return html`
      <sl-viewer-toolbar heading=${this.heading(photo)}></sl-viewer-toolbar>
      <div class="body">
        ${this.renderStage(photo)}
        <sl-photo-people
          .people=${photo.people}
          .photoId=${photo.id}
          .hovered=${this.shownKey}
          .origin=${photo.origin}
          .details=${{
            title: photo.title,
            description: photo.description,
            date: photo.date === null ? null : gedcomDate(photo.date),
            place: photo.place
          }}
          @box-hover=${this.onHover}
          @box-reveal=${(e: CustomEvent<Box>) => {
            this.stage.reveal(e.detail);
          }}
          @edit-details=${() => {
            this.renderRoot.querySelector('sl-photo-layer')?.openDetails();
          }}
        ></sl-photo-people>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-viewer': PhotoViewerElement;
  }
}
