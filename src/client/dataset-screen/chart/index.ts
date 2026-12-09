import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing, ReactiveElement } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import { SLIDE_MS } from '@/client/common/components/side-dock';
import { reportView } from '@/client/common/data/last-view';
import { cousinsOn } from '@/client/common/data/prefs/cousins';
import { preferredGenerations } from '@/client/common/data/prefs/generations';
import { appState } from '@/client/common/state';
import type { AppState, ChartView } from '@/client/common/state';
import { ViewerMemory } from '@/client/common/state/viewer-memory';
import { avatarHref, onAvatarReady } from '@/client/common/ui/avatars/cache';

import { buildChart } from './build';
import type { EmitOutput, Extents, Point } from './build/emit';
import { cardMenuAt } from './card-menu';
import type { CardMenu } from './card-menu';
import { comfortOf, coreIds } from './comfort';
import { chartKeyFrom } from './keys';
import type { ChartKey } from './keys';
import { cardHalf, dims, renderBox, renderEdge } from './renderer';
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

// The Hourglass chart of the dataset screen. It pans and zooms, and it keeps
// its Root, Selected person, pan and zoom in the URL. The screen gives it the
// Generations.
@customElement('sl-chart')
class ChartElement extends SignalWatcher(LitElement) {
  static override styles = treeViewStyles;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ type: Number, reflect: true }) gen = preferredGenerations();

  @state() private menu: CardMenu | null = null;
  // A change of Generations writes the URL after its pin applies.
  private genUrlPending = false;
  // The Cousins choice of the last build. A change builds the chart again, as
  // a change of Generations does.
  private drawnCousins = cousinsOn.get();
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
  // is ready. See avatars/cache.ts.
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

  // The dataset screen adds the dock in the same step that shows the chart. So
  // each update of the chart waits for a pending update of the screen. Else the
  // canvas measures its origin before the dock is there, and the chart moves.
  protected override async scheduleUpdate() {
    const screen = this.getRootNode();
    if (
      screen instanceof ShadowRoot &&
      screen.host instanceof ReactiveElement
    ) {
      // A failed update of the screen must not stop the updates of the chart.
      await screen.host.updateComplete.catch(() => undefined);
    }
    await super.scheduleUpdate();
  }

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

  // Glides the card with the ring away from an opening dock, together with its
  // slide. The dock covers `coverPx` of the chart. Else the card would be under
  // the dock, off the screen.
  showRingedBeside(coverPx: number) {
    const box = this.ring.box;
    if (box === undefined) return;
    this.viewport.showCard([box.pos], cardHalf, coverPx, SLIDE_MS);
  }

  private step(step: Step) {
    const next = this.ring.step(step);
    if (next === null) return;
    this.requestUpdate();
    this.viewport.showCard([next.pos], cardHalf, 0, SLIDE_MS);
  }

  // True once after a change of Cousins. Then the URL waits for the pin, as
  // after a change of Generations.
  private cousinsChanged() {
    const changed = cousinsOn.get() !== this.drawnCousins;
    this.drawnCousins = cousinsOn.get();
    if (changed) this.genUrlPending = true;
    return changed;
  }

  override willUpdate(changed: PropertyValues) {
    // A change of Generations builds the chart again with different extents.
    // Root would move on the screen, because chart (0,0) maps through
    // extents.min. So this records the current screen pixel of Root, and the
    // pin after the build keeps it in place.
    const limitChanged = this.cousinsChanged() || changed.has('gen');
    if (
      limitChanged &&
      this.viewport.panReady &&
      !this.viewport.hasPendingViewport
    ) {
      // Silent. updated() writes the URL after the pin applies.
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
    if (!firstRoot && (rerooted || limitChanged)) {
      this.transition.capture(rerooted ? 'root' : 'generation');
    }
  }

  override updated(changed: PropertyValues<this>) {
    if (changed.get('gen') !== undefined) this.genUrlPending = true;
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
    // After a change of Generations, the URL gets the pan that the pin set. The
    // pin can wait for a later render, so updated() waits before it writes the
    // URL.
    if (this.genUrlPending && !this.viewport.hasPendingViewport) {
      this.genUrlPending = false;
      this.writeUrl();
    }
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
    return this.state.tree.people.get().persons;
  }

  private get rootId() {
    return this.state.chart.root.get();
  }

  private get indices() {
    return {
      ...this.state.tree.people.get(),
      levels: this.gen,
      cousins: cousinsOn.get()
    };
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
    const { spouseFamsByPerson } = this.state.tree.people.get();
    this.chartComfort = comfortOf(
      chart.boxes,
      coreIds(this.rootId, spouseFamsByPerson.get(this.rootId) ?? [])
    );
    return this.renderCanvas(chart);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-chart': ChartElement;
  }
}
