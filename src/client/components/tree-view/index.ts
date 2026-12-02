import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import { preferredGenerations } from '@/client/generations';
import { reportView } from '@/client/last-view';
import { appState } from '@/client/state';
import type { AppState, ChartView } from '@/client/state';
import { ViewerMemory } from '@/client/viewer-memory';

import '../person-panel';
import '../photo-viewer';
import '../scan-viewer';

import {
  detailsOpen,
  detailsWidth,
  setDetailsOpen,
  setDetailsWidth
} from '../person-panel/helpers';

import '../find-person';
import '../corner-lists';
import '../settings';

import type { PickEvent } from '../person-search';
import type { GenerationsChangeEvent } from '../settings';
import { RAIL_PX, SLIDE_MS } from '../side-dock';
import type { OpenChangeEvent, WidthChangeEvent } from '../side-dock';
import { avatarHref, onAvatarReady } from './avatar-cache';
import { buildChart } from './build';
import { cardMenuAt } from './card-menu';
import type { CardMenu } from './card-menu';
import { comfortOf, coreIds } from './comfort';
import type { EmitOutput, Extents, Point } from './emit';
import { chartKeyFrom } from './keys';
import type { ChartKey } from './keys';
import { cardHalf, dims, formatName, renderBox, renderEdge } from './renderer';
import { SelectedBox } from './selected-box';
import type { Step } from './steps';
import { treeViewStyles } from './styles';
import { TransitionController } from './transition';
import { paintOrder, renderGhosts, scheduleVars } from './transition/paint';
import { buildHash, parseHashView, urlView } from './url-state';
import type { Bounds, ParsedView } from './url-state';
import { ViewportController } from './viewport';
import type { Comfort, ViewportOptions } from './viewport';

const SVG_MARGIN_PX = 24;
const VIEWPORT_OPTIONS: ViewportOptions = {
  scaleBounds: { minScale: 0.25, maxScale: 2 },
  wheelZoomK: 0.001,
  fitOptions: { maxScale: 1, marginPx: 24 },
  momentumOptions: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
  dragThresholdPx: 4,
  svgMarginPx: SVG_MARGIN_PX
};

const URL_BOUNDS: Bounds = {
  minZoom: VIEWPORT_OPTIONS.scaleBounds.minScale,
  maxZoom: VIEWPORT_OPTIONS.scaleBounds.maxScale
};

@customElement('sl-tree-view')
class TreeViewElement extends SignalWatcher(LitElement) {
  static override styles = treeViewStyles;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ type: Number, reflect: true }) gen = preferredGenerations();
  // The name of the dataset, for the link of the Settings popover back to the
  // chooser.
  @property({ attribute: false }) datasetName: string | null = null;

  // Open or closed, as at the last visit. Its header or rail changes it.
  @state() private details = detailsOpen();
  @state() private detailsWidth = detailsWidth();
  @state() private menu: CardMenu | null = null;
  private readonly viewerMemory = new ViewerMemory();

  // The render records this. So the viewport port can change chart-local
  // coordinates to canvas pixels with the same extents as the SVG.
  private chartExtents: Extents | null = null;
  private chartComfort: Comfort | null = null;
  // The people of the chart, so the selection of another person builds the
  // chart again around them. Also the card with the ring.
  private readonly ring = new SelectedBox({
    select: (id) => {
      this.state.chart.step(id);
    }
  });
  // Root of the last draw, to separate a Relayout from the first chart.
  private drawnRoot: number | null = null;
  private detach: (() => void) | null = null;

  // A sticky flag. After the user sets a zoom (from the URL or after a
  // gesture), the URL keeps `zoom`, also when it equals the auto-fit value.
  // This prevents an equality test of floats against defaults from the canvas.
  private hasUserZoom = false;
  private hasUserPan = false;

  // The browser crops avatars outside the render. The chart repaints when each
  // is ready. See avatar-cache.
  private avatarUnsub: (() => void) | null = null;

  private readonly viewport = new ViewportController(
    this,
    {
      chartExtents: () => this.chartExtents,
      canvasSize: () => {
        const c = this.queryCanvas();
        return c === null
          ? null
          : { width: c.clientWidth, height: c.clientHeight };
      },
      canvasRect: () => this.queryCanvas()?.getBoundingClientRect() ?? null,
      comfort: () => this.chartComfort,
      onSettle: () => {
        this.hasUserZoom = true;
        this.hasUserPan = true;
        this.writeUrl();
      },
      onHold: () => {
        this.writeUrl();
      }
    },
    VIEWPORT_OPTIONS
  );

  private readonly transition = new TransitionController(this, {
    toScreen: (p) => this.viewport.chartToScreen(p),
    scale: () => this.viewport.scale,
    root: () => this.renderRoot,
    panReady: () => this.viewport.panReady,
    camera: () => this.viewport.takeNudgeShift()
  });

  // The items that the chart store moves: the viewport and the URL.
  private readonly chartView: ChartView = {
    draws: (id) => this.ring.copiesOf(id).length > 0,
    drawn: () => this.ring.people(),
    show: (id, at) => {
      const copies = this.ring.copiesOf(id);
      const cards = at ?? copies.map((b) => b.pos);
      const shown = this.viewport.showCard(cards, cardHalf, 0, SLIDE_MS);
      // A click already picked its box.
      if (at === null) this.ring.pick(copies[shown ?? 0]?.key ?? null);
    },
    rerooting: (pin) => {
      // Without a pin from a click, the new Root goes to the canvas centre. So
      // it does not go to the old offset of the last Root.
      this.viewport.beginReroot(pin ?? this.canvasCenter(), { nudge: true });
    },
    writeUrl: (push) => {
      if (!push) {
        this.writeUrl();
        return;
      }
      // Two steps. push has only root and zoom. The pin applies in updated().
      // Then writeUrl of onSettle adds pan with a replaceState.
      history.pushState(
        null,
        '',
        buildHash({
          rootId: this.rootId!,
          pan: null,
          zoom: this.hasUserZoom ? this.viewport.scale : null
        })
      );
      reportView();
    },
    // The draw reads the people again, and the ring gets the drawn people.
    redrawn: async () => {
      await this.updateComplete;
    }
  };

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener('hashchange', this.onHashChange);
    window.addEventListener('keydown', this.onKeyDown);
    this.avatarUnsub = onAvatarReady(() => {
      this.requestUpdate();
    });
    this.detach = this.state.chart.attach(this.chartView);
    void this.state.chart.load(this.arrive);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('hashchange', this.onHashChange);
    window.removeEventListener('keydown', this.onKeyDown);
    this.ring.cancel();
    this.avatarUnsub?.();
    this.avatarUnsub = null;
    this.detach?.();
    this.detach = null;
  }

  // Back or forward waits for a pending change in the Scan viewer. A continued
  // edit puts the URL back.
  private readonly onHashChange = () => {
    this.ring.cancel();
    const back =
      this.rootId === null ? null : this.buildCurrentHash(this.rootId);
    this.state.chart.follow(this.followHash, () => {
      if (back !== null) history.replaceState(null, '', back);
    });
    reportView();
  };

  // The view of the URL. Its pan and zoom come back as the chart moves. With a
  // stored pan, the deferred restore has priority.
  private readonly followHash = () => {
    const parsed = parseHashView(location.hash, URL_BOUNDS);
    this.restoreViewportFromHash(parsed);
    return urlView(parsed);
  };

  // The view of the URL at the arrival. Its zoom and pan apply before the first
  // pin of the chart. So chart (0,0) goes to the canvas centre with the zoom of
  // the URL, not with the default 1.
  private readonly arrive = () => {
    const parsed = parseHashView(location.hash, URL_BOUNDS);
    if (parsed.zoom !== null) {
      this.viewport.setScale(parsed.zoom);
      this.hasUserZoom = true;
    }
    if (parsed.pan !== null) {
      this.viewport.setPan(parsed.pan);
      this.hasUserPan = true;
    }
    return urlView(parsed);
  };

  // Defers the pan and zoom of the URL to updated() (applyPendingViewport), and
  // does not change the viewport now. The Transition records its FLIP "First"
  // through the live pan and scale in willUpdate. An early change would record
  // the new viewport and remove the slide. A click also defers through the
  // pending pin. So a back or forward change of Root animates as a click does.
  private restoreViewportFromHash(parsed: ParsedView) {
    const nextZoom =
      parsed.zoom !== null && parsed.zoom !== this.viewport.scale
        ? parsed.zoom
        : null;
    if (nextZoom !== null) this.hasUserZoom = true;
    if (parsed.pan !== null) this.hasUserPan = true;
    this.viewport.restoreViewportDeferred(parsed.pan, nextZoom);
  }

  // The keys of the chart, when no element with its own keys is open.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (this.keysElsewhere()) return;
    const key = chartKeyFrom(e);
    if (key === null) return;
    // The chart handles the key also when it has no target, so WebKit does not
    // beep.
    e.preventDefault();
    this.press(key);
  };

  private keysElsewhere() {
    return (
      this.menu !== null ||
      this.state.viewer.opened.get() !== null ||
      this.state.photoViewer.opened.get() !== null
    );
  }

  private press(key: ChartKey) {
    if (key === 'root') this.makeSelectedRoot();
    else this.step(key);
  }

  private makeSelectedRoot() {
    const box = this.ring.box;
    if (box === undefined || box.personId === this.rootId) return;
    this.ring.cancel();
    this.state.chart.makeRoot(
      box.personId,
      this.viewport.chartToScreen(box.pos)
    );
  }

  // Glides the card with the ring away from the opening dock, together with its
  // slide. Else the card would be under the dock, off the screen.
  private showRingedBeside() {
    const box = this.ring.box;
    if (box === undefined) return;
    const cover = this.detailsWidth - RAIL_PX;
    this.viewport.showCard([box.pos], cardHalf, cover, SLIDE_MS);
  }

  private step(step: Step) {
    const next = this.ring.step(step);
    if (next === null) return;
    this.requestUpdate();
    this.viewport.showCard([next.pos], cardHalf, 0, SLIDE_MS);
  }

  override willUpdate(changed: PropertyValues) {
    // A change of Generations builds the chart again with different extents.
    // Root would move on the screen, because chart (0,0) maps through
    // extents.min. So this records the current screen pixel of Root, and the
    // pin after the build keeps it in place.
    if (
      changed.has('gen') &&
      this.viewport.panReady &&
      !this.viewport.hasPendingViewport
    ) {
      // Silent. The Generations handler writes the URL itself after the change
      // applies.
      this.viewport.beginReroot(this.viewport.chartToScreen({ x: 0, y: 0 }), {
        silent: true
      });
    }
    // A Root or Generation Relayout first records the chart on the screen, so
    // the Transition can animate from it. A change of the Generation limit
    // keeps the same Root, and matches by unique key. A change of Root matches
    // by personId or baseKey. The first Root has no earlier chart. Here the DOM
    // and viewport still show the old chart, because the render commits in
    // update() and the pin applies in updated(). So the capture maps through
    // the old pan and extents.
    const root = this.rootId;
    const rerooted = root !== this.drawnRoot;
    const firstRoot = rerooted && this.drawnRoot === null;
    this.drawnRoot = root;
    if (!firstRoot && (rerooted || changed.has('gen'))) {
      this.transition.capture(rerooted ? 'root' : 'generation');
    }
  }

  override updated(_changed: PropertyValues) {
    if (this.state.chart.loading.get() || this.rootId === null) return;
    this.viewerMemory.chartDrawn(this.state);
    this.viewport.attachCanvas(this.queryCanvas());
    this.viewport.ensureInitialPan();
    // A pending viewport change (the click pin, or a restore of pan and zoom by
    // back or forward) moves the pan for the new layout. A Move before that
    // change would offset every card by that delta. The change here starts one
    // more render. So the Move waits for the next updated() (deferred ===
    // false), where the viewport is final. settle() does nothing when there is
    // no recorded move.
    const deferred = this.viewport.hasPendingViewport;
    this.viewport.applyPendingViewport();
    if (!deferred) this.transition.settle();
  }

  private queryCanvas() {
    return this.renderRoot.querySelector<HTMLElement>('.canvas');
  }

  private canvasCenter(): Point | null {
    const canvas = this.queryCanvas();
    if (canvas === null) return null;
    return { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  }

  private get persons() {
    return this.state.chart.people.get().persons;
  }

  private get rootId() {
    return this.state.chart.root.get();
  }

  // The persons and families of the chart.
  private get indices() {
    return { ...this.state.chart.people.get(), levels: this.gen };
  }

  private get selectedId() {
    return this.state.selected.id.get();
  }

  private writeUrl() {
    if (this.rootId === null) return;
    history.replaceState(null, '', this.buildCurrentHash(this.rootId));
    reportView();
  }

  private buildCurrentHash(rootId: number) {
    return buildHash({
      rootId,
      selectedId: this.selectedId,
      pan: this.hasUserPan ? this.viewport.pan : null,
      zoom: this.hasUserZoom ? this.viewport.scale : null
    });
  }

  // Search, the lists (Volumes, Photos, Reminders, Changes) and Settings. They
  // float over the top-right corner of the chart, and over the row of the Scan
  // viewer while it covers the chart.
  private renderCorner() {
    return html`
      <div class="corner">
        <sl-find-person
          .persons=${this.persons}
          @pick=${(e: PickEvent) => {
            this.state.chart.select(e.detail.id);
          }}
        ></sl-find-person>
        <sl-corner-lists></sl-corner-lists>
        <sl-settings
          .generations=${this.gen}
          .datasetName=${this.datasetName}
          @generations-change=${async (e: GenerationsChangeEvent) => {
            this.gen = e.detail;
            // Waits for the silent pin of the Generations change in updated(),
            // before it writes the pan into the URL.
            await this.updateComplete;
            this.writeUrl();
          }}
        ></sl-settings>
      </div>
    `;
  }

  // The person of the dock: the person of the details in the panel. So the
  // header changes with the panel, not before it. Until details come, or after
  // a failed load, it is the Selected person.
  private dockPerson() {
    const id = this.selectedId;
    const selected = id === null ? undefined : this.persons.get(id);
    const { details, error } = this.state.selected;
    const shownId = details.get()?.id;
    if (shownId === undefined || error.get() !== null) return selected;
    return this.persons.get(shownId) ?? selected;
  }

  private renderDock() {
    const selected = this.dockPerson();
    const { mediaUrl } = this.state.api;
    const photo =
      selected === undefined ? null : avatarHref(selected, mediaUrl);
    return html`
      <sl-side-dock
        heading=${selected === undefined ? '' : formatName(selected)}
        ?open=${this.details}
        .width=${this.detailsWidth}
        @open-change=${(e: OpenChangeEvent) => {
          if (e.detail) this.showRingedBeside();
          this.details = e.detail;
          setDetailsOpen(e.detail);
        }}
        @width-change=${(e: WidthChangeEvent) => {
          this.detailsWidth = e.detail;
          setDetailsWidth(e.detail);
        }}
      >
        <sl-person-header
          slot="header"
          .person=${selected ?? null}
          .photo=${photo}
        ></sl-person-header>
        <sl-person-panel ?docked=${this.details}></sl-person-panel>
      </sl-side-dock>
    `;
  }

  // The viewers over the chart, while one shows a source, an Image or a Photo.
  // Both belong to the Selected person (ADR-0011). Only one is open at a time.
  private renderViewer() {
    if (this.state.viewer.opened.get() !== null) {
      return html`<sl-scan-viewer></sl-scan-viewer>`;
    }
    if (this.state.photoViewer.opened.get() !== null) {
      return html`<sl-photo-viewer></sl-photo-viewer>`;
    }
    return nothing;
  }

  private renderCanvas(chart: EmitOutput) {
    const { min, max } = chart.extents;
    const vbX = min.x - SVG_MARGIN_PX;
    const vbY = min.y - SVG_MARGIN_PX;
    const vbW = max.x - min.x + SVG_MARGIN_PX * 2;
    const vbH = max.y - min.y + SVG_MARGIN_PX * 2;
    const { pan, scale, panReady, dragging } = this.viewport;
    // Gives the painted chart to the Transition. So the next relayout can read
    // the old position of each card and edge before the replacement. The
    // Transition chooses the items that fade in, after the pin of the relayout
    // settles.
    if (panReady) this.transition.retainChart(chart);
    const enteringKeys = this.transition.enteringBoxKeys;
    const movingKeys = this.transition.movingKeys;
    const boxes = paintOrder(chart.boxes, movingKeys, enteringKeys);
    const leaving = this.transition.leaving;
    return html`
      <div
        class="canvas ${dragging ? 'dragging' : ''}"
        style=${scheduleVars(this.transition.schedule)}
        @mousedown=${this.viewport.onMouseDown}
        @dblclick=${this.viewport.onDblClick}
      >
        ${
          panReady
            ? renderGhosts(leaving, this.persons, this.state.api.mediaUrl)
            : nothing
        }
        ${
          panReady
            ? html`<div
                class="pan"
                style="transform: translate(${Math.round(pan.x)}px, ${Math.round(
                  pan.y
                )}px)"
              >
                <svg
                  viewBox="${vbX} ${vbY} ${vbW} ${vbH}"
                  width=${vbW * scale}
                  height=${vbH * scale}
                >
                  <g class="edges">
                    ${repeat(
                      chart.lines,
                      (l) => l.key,
                      (l) =>
                        renderEdge(
                          l,
                          this.transition.enteringEdgeKeys.has(l.key)
                        )
                    )}
                  </g>
                  ${repeat(
                    boxes,
                    (b) => b.key,
                    (b) => {
                      const person = this.persons.get(b.personId);
                      if (person === undefined) return nothing;
                      return renderBox(
                        b,
                        person,
                        {
                          photo: avatarHref(person, this.state.api.mediaUrl),
                          selected: this.ring.isRinged(b),
                          entering: enteringKeys.has(b.key)
                        },
                        {
                          click: (e: MouseEvent) => {
                            // A Ctrl-click is the right-click of the Mac.
                            if (this.viewport.dragMoved || e.ctrlKey) return;
                            if (this.ring.isRinged(b)) return;
                            this.ring.pick(b.key);
                            this.state.chart.select(b.personId, [b.pos]);
                          },
                          contextmenu: (e: MouseEvent) => {
                            this.menu = cardMenuAt(e, b);
                          }
                        }
                      );
                    }
                  )}
                </svg>
              </div>`
            : nothing
        }
        <sl-card-menu
          .menu=${this.menu}
          .rootId=${this.rootId}
          @make-root=${(e: CustomEvent<CardMenu>) => {
            // The pin of the person of the card is the draw location of their
            // card, from layout coordinates. Label widths change with the
            // length of the name. They would move it across many re-roots back
            // and forth.
            this.state.chart.makeRoot(
              e.detail.personId,
              this.viewport.chartToScreen(e.detail.pos)
            );
          }}
          @close=${() => {
            this.menu = null;
          }}
        ></sl-card-menu>
      </div>
    `;
  }

  override render() {
    // The corner also renders during the loading and empty states. So the link
    // back to the chooser (in Settings) is always there.
    return html`${this.renderBody()}${this.renderCorner()}`;
  }

  private renderBody() {
    const { loading, error } = this.state.chart;
    if (error.get() !== null) {
      return html`<div class="empty">Couldn't load: ${error.get()}</div>`;
    }
    if (loading.get()) return html`<div class="empty">Loading…</div>`;
    if (this.rootId === null) {
      return html`<div class="empty">No people in database.</div>`;
    }
    const chart = buildChart(this.rootId, this.indices, dims);
    if (chart === null) {
      return html`<div class="empty">No data for this person.</div>`;
    }
    this.chartExtents = chart.extents;
    this.ring.drawn(chart, this.selectedId, (centers) =>
      this.viewport.cardInView(centers, cardHalf)
    );
    const { spouseFamsByPerson } = this.state.chart.people.get();
    this.chartComfort = comfortOf(
      chart.boxes,
      coreIds(this.rootId, spouseFamsByPerson.get(this.rootId) ?? [])
    );
    return html`
      <div class="main">
        ${this.renderDock()}
        <div class="chart-area">
          ${this.renderCanvas(chart)} ${this.renderViewer()}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-tree-view': TreeViewElement;
  }
}
