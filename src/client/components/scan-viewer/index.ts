import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { appState } from '@/client/state';
import type { AppState, ImageOpen, LinkOpen } from '@/client/state';
import { foundKeys } from '@/client/state/vision-batch';
import { ViewerMemory } from '@/client/viewer-memory';

import { PictureStage } from '../box-stage/stage';
import { controlStyles, viewerStyles } from '../box-stage/styles';
import { ImageArrival } from './arrival';
import { entryBoxes, entryRow } from './entries';
import type { ChooseDetail } from './entry-form';
import { entriesShown, layers } from './frame';
import { rowsShown } from './helpers';
import { imageAfter, stepOf } from './keys';
import { stageNote } from './note';
import type { Away } from './note';
import { Prefetch } from './prefetch';
import { scanViewerStyles } from './styles';

import '../box-stage/boxes';
import '../box-stage/close';
import './empty';
import './entry-form';
import './layer';
import './nav';
import './page-bubble';
import './people';
import './toolbar';

// The Scan viewer: the Image the viewer store shows, over the chart, to
// zoom into and step through its Volume. The record itself stays in the
// dock, marked there, so the toolbar only names the Volume, and the Image
// controls float over the scan. Beside the scan, the people of the tree
// linked to the Image shown; an entry can be cited for the Selected
// person's family. A source with no Link opens with no Volume and says
// why. It stays that way until one of its parish's Volumes is chosen.
@customElement('sl-scan-viewer')
class ScanViewerElement extends SignalWatcher(LitElement) {
  static override styles = [controlStyles, viewerStyles, scanViewerStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  // What's drawn while the Image shown arrives, and the frame it's in.
  private readonly arrival = new ImageArrival(this, {
    imageUrl: (volumeId, image, retry) =>
      this.state.api.imageUrl(volumeId, image, retry),
    thumbUrl: (volumeId, image) => this.state.api.thumbUrl(volumeId, image),
    prefetch: new Prefetch(),
    placeView: (change) => {
      this.stage.placeView(change);
    },
    failed: () => {
      void this.viewer.imageFailed();
      void this.askOffloaded();
    }
  });
  // The Volume found offloaded when one of its Images failed, and why
  // the Image can't be had, which the note says.
  @state() private offloaded: { id: string; away: Away } | null = null;
  // The Image panned and zoomed, fitted once the first of the Volume is.
  private readonly stage = new PictureStage(this, {
    stage: () => this.renderRoot.querySelector('.stage'),
    size: () => this.frame?.size ?? null,
    footRoom: () => this.navRoom()
  });
  // The key of the entry picked out, on the scan and in the list.
  @state() private hovered: string | null = null;

  // What it was last opened on; a new source or Image moves focus here
  // once it's shown.
  private opened: LinkOpen | ImageOpen | null = null;
  private focusing = false;
  // A region of its own, focused when it opens a source and reached with
  // Tab. Its keys work while it's open, wherever focus is.
  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'region');
    this.setAttribute('aria-label', 'Scan viewer');
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    window.addEventListener('keydown', this.onKeyDown);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private get viewer() {
    return this.state.viewer;
  }

  private get image() {
    return this.viewer.image.get();
  }

  private get frame() {
    return this.arrival.frame;
  }

  // A new Volume or Image starts arriving, over the last Image until it
  // does, and a new source moves focus here.
  override willUpdate() {
    const volumeId = this.viewer.volume.get()?.id ?? null;
    const count = this.viewer.count.get();
    if (this.arrival.show(volumeId, this.image, count)) this.hovered = null;
    const opened = this.viewer.opened.get();
    if (opened !== this.opened) {
      this.opened = opened;
      this.focusing = opened !== null;
    }
  }

  override updated() {
    // Kept for the next time the dataset is entered.
    ViewerMemory.viewerMoved(this.state);
    if (this.focusing) {
      this.focusing = false;
      this.focus({ preventScroll: true });
    }
  }

  // ------------------------------------------------------------ view

  // How much of the stage's foot the page nav takes, clear of the Image above
  // it by as much as it is of the foot below.
  private navRoom() {
    const stage = this.renderRoot.querySelector('.stage');
    const nav = this.renderRoot.querySelector('sl-scan-nav');
    if (stage === null || nav === null) return 0;
    const foot = stage.getBoundingClientRect().bottom;
    const { top, bottom, height } = nav.getBoundingClientRect();
    return height === 0 ? 0 : foot - top + (foot - bottom);
  }

  // Esc backs out one step: from a way out waiting on the pending Box back
  // to editing, from editing (dropping the Box, as Cancel does) or a
  // Discard waiting, else out of the viewer. What lies over the viewer, a
  // menu or a corner popover, takes Esc first and stops it. The arrows,
  // Home and End step (see keys.ts), except while a Box is pending. Every key handled here is marked so,
  // or WKWebView hands it on to macOS, which beeps at it.
  private editing() {
    return this.viewer.pending.get() !== null || this.viewer.discarding.get();
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.viewer.leaving.get()) this.viewer.answer('keep');
      else if (this.editing()) this.viewer.cancel();
      else this.viewer.close();
      return;
    }
    const step = stepOf(e, this.viewer.pending.get() !== null);
    if (step === null) return;
    e.preventDefault();
    if (step.image === undefined) {
      this.viewer.step(step.source!);
      return;
    }
    const to = imageAfter(step.image, this.image, this.viewer.count.get());
    if (to !== null) this.viewer.show(to);
  };

  // The scan's own menu in place of WebKit's, except in the Image number,
  // where WebKit's has copy and paste. On the source's own entry Box it's
  // that Box's menu.
  private readonly onContextMenu = (e: MouseEvent) => {
    const path = e.composedPath();
    if (path[0] instanceof HTMLInputElement) return;
    e.preventDefault();
    this.stage.stopMomentum();
    const at = this.stage.toStage({ x: e.clientX, y: e.clientY });
    const onBox = path.some(
      (t) => t instanceof HTMLElement && t.dataset.own === 'true'
    );
    this.renderRoot.querySelector('sl-scan-layer')?.openMenu(at, onBox);
  };

  private async askOffloaded() {
    const id = this.viewer.volume.get()?.id;
    if (id === undefined) return;
    const { app } = this.state;
    const [is, folder] = await Promise.all([
      app.isOffloaded({ volumeId: id }).catch(() => false),
      app.offloadFolder().catch(() => null)
    ]);
    if (!is) {
      this.offloaded = null;
      return;
    }
    const away: Away =
      folder !== null && !folder.attached ? 'folder away' : 'offloaded';
    this.offloaded = { id, away };
  }

  // ------------------------------------------------------------ render

  private renderNote() {
    const retry = () => {
      this.arrival.retry();
    };
    const { loading } = this.arrival;
    const { offloaded } = this;
    const shownId = this.viewer.volume.get()?.id;
    const away =
      offloaded !== null && offloaded.id === shownId ? offloaded.away : null;
    return stageNote(
      this.viewer,
      { loading, over: this.stage.view !== null, away },
      retry
    );
  }

  // The thumbnail, blurred, at `transform`; hidden without one.
  private renderThumb(transform: string | null) {
    const { thumb } = this.arrival;
    if (thumb === null) return nothing;
    return html`<img
      class="thumb ${transform === null ? 'hidden' : ''}"
      src=${thumb.url}
      alt=""
      draggable="false"
      style=${transform === null ? '' : `transform: ${transform}`}
    />`;
  }

  private renderImages() {
    const { frame } = this;
    const { thumb, loading, fading, drawnUrl } = this.arrival;
    const shown = layers(this.stage.view, frame, {
      thumb: thumb?.size ?? null,
      loading,
      fading
    });
    return html`
      ${
        shown.frame === null || frame === null
          ? nothing
          : html`<div
              class="frame"
              style="width: ${frame.size.width}px; height: ${
                frame.size.height
              }px; transform: ${shown.frame}"
            ></div>`
      }
      ${this.renderThumb(shown.thumb)}
      ${
        drawnUrl === null
          ? nothing
          : html`<img
              class=${shown.full === null ? 'hidden' : shown.fade ? 'fade' : ''}
              src=${drawnUrl}
              alt=${`Image ${this.image}`}
              draggable="false"
              style=${shown.frame === null ? '' : `transform: ${shown.frame}`}
              @transitionend=${() => {
                this.arrival.fadeEnded();
              }}
            />`
      }
    `;
  }

  private readonly onHover = (e: CustomEvent<string | null>) => {
    this.hovered = e.detail;
  };

  // The entry's first person picked, as their row is.
  private readonly onPick = (e: CustomEvent<string>) => {
    const { citations } = this.viewer;
    const rows = citations.get();
    if (!Array.isArray(rows)) return;
    const row = entryRow(rows, this.image, e.detail);
    if (row !== null) this.state.chart.pick(row);
  };

  // Boxes around the entries whose place is known, once the full Image is
  // shown; the source's own gives way to its change pending, but not to a
  // new Citation's.
  private renderEntries(source: LinkOpen | null) {
    if (!entriesShown(this.frame, this.arrival.loading)) return nothing;
    const { citations, pending } = this.viewer;
    const shown = rowsShown(citations.get(), source, pending.get());
    const boxes = entryBoxes(shown, this.image, {
      current: source?.citation.id ?? null,
      discarding: this.viewer.discarding.get(),
      shown: foundKeys(this.viewer.visionBatch.get())
    });
    return html`
      <sl-stage-boxes
        .boxes=${boxes}
        .view=${this.stage.view}
        .hovered=${this.hovered}
        @box-hover=${this.onHover}
        @box-pick=${this.onPick}
      ></sl-stage-boxes>
    `;
  }

  private renderStage(source: LinkOpen | null) {
    return html`
      <div
        class="stage ${this.stage.dragging ? 'dragging' : ''}"
        @mousedown=${this.stage.onMouseDown}
        @wheel=${this.stage.onWheel}
        @gesturestart=${this.stage.onGestureStart}
        @gesturechange=${this.stage.onGestureChange}
        @gestureend=${this.stage.onGestureEnd}
        @dblclick=${this.stage.onDblClick}
        @contextmenu=${this.onContextMenu}
      >
        ${this.renderImages()} ${this.renderEntries(source)}
        ${this.renderNote()}
        <sl-scan-page></sl-scan-page>
        <sl-viewer-close
          @close=${() => {
            this.viewer.close();
          }}
        ></sl-viewer-close>
        <sl-scan-nav></sl-scan-nav>
        <sl-scan-layer
          .view=${this.stage.view}
          .frame=${this.frame}
          ?canEdit=${entriesShown(this.frame, this.arrival.loading)}
        ></sl-scan-layer>
      </div>
    `;
  }

  // A pane's presses stop at it, so what's open over the scan closes
  // here, as a press elsewhere would.
  private readonly closeLayerPopup = () => {
    this.renderRoot.querySelector('sl-scan-layer')?.closePopup();
  };

  // Beside the scan, a pending Entry's pane or People here.
  private renderPeople() {
    const pending = this.viewer.pending.get();
    if (pending !== null) {
      return html`<sl-scan-entry
        @mousedown=${this.closeLayerPopup}
        @choose=${(e: CustomEvent<ChooseDetail>) => {
          this.renderRoot
            .querySelector('sl-scan-layer')
            ?.openPick(e.detail.at, e.detail.role);
        }}
      ></sl-scan-entry>`;
    }
    return html`
      <sl-scan-people
        .hovered=${this.hovered}
        @box-hover=${this.onHover}
      ></sl-scan-people>
    `;
  }

  override render() {
    if (this.viewer.opened.get() === null) return nothing;
    const source = this.viewer.source.get();
    const volume = this.viewer.volume.get();
    if (volume === null) {
      if (source?.link !== null) return nothing;
      return html`
        <sl-scan-toolbar></sl-scan-toolbar>
        <div class="body">
          <sl-scan-empty
            .unlinked=${source.unlinked}
            .cited=${source.citation.cited}
          ></sl-scan-empty>
        </div>
      `;
    }
    return html`
      <sl-scan-toolbar></sl-scan-toolbar>
      <div class="body">${this.renderStage(source)} ${this.renderPeople()}</div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-viewer': ScanViewerElement;
  }
}
