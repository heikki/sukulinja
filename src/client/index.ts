import { ContextProvider } from '@lit/context';
import { css, html, LitElement } from 'lit';
import type { ReactiveElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import './common/components/settings';
import './dataset-list';
import './dataset-screen';

import { preloadSettings } from './common/components/settings/known';
import { currentSlug } from './common/data/current-slug';
import { ApiError, openDatasetApi } from './common/data/dataset-api';
import { openAppApi } from './common/data/dataset-api/app';
import type { AppApi } from './common/data/dataset-api/app';
import { openLifecycleApi } from './common/data/dataset-api/lifecycle';
import { reportView } from './common/data/last-view';
import { appApi, appState, openAppState } from './common/state';
import type { AppState } from './common/state';
import { trackFocusRings } from './common/ui/focus-ring';
import { watchDrops } from './common/ui/picture-drop';
import { quietUnhandledKeys } from './common/ui/quiet-keys';
import { preloadPhotos } from './dataset-screen/corner/photos';

const appStyles = css`
  /* A full-height column, so the chooser and empty screens can be in the
     centre while their content is short. */
  :host {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  /* There is no bar. Settings floats in the top-right corner, as on the
     chart (dataset-screen styles). The title of the window names the app. */
  sl-settings {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
  }
  /* The list fills the column, so that its content can be in the centre. */
  sl-dataset-list {
    display: flex;
    flex: 1;
    flex-direction: column;
  }
`;

// Asks for data early, when a page opens. So a popover or tab draws immediately
// at its full size at the first open, and does not grow as answers come. Every
// page, also the chooser, asks for the rows of Settings. Each dataset asks for
// its Volumes and Photos. Each answer goes where its screen looks first. The
// screen still asks again when it opens.
export function preload(app: AppApi, dataset: AppState | null) {
  preloadSettings(app);
  if (dataset === null) return;
  void dataset.volumes.preload();
  preloadPhotos(dataset);
}

// The app state of the dataset, which `host` provides over the `app` of the
// install. The function gets the slug as a parameter. The app build sets
// undecorated fields before decorated fields, so `slug` of the host is not set
// yet when this runs.
function provideDataset(
  host: ReactiveElement,
  slug: string | null,
  app: AppApi
) {
  if (slug === null) return null;
  // aria-busy tells that a write is not done. The e2e tests wait for its end
  // before each step.
  const state = openAppState(openDatasetApi(slug), app, (count) => {
    host.setAttribute('aria-busy', String(count > 0));
  });
  return new ContextProvider(host, { context: appState, initialValue: state });
}

// The root of the page. Without a dataset in the URL, it shows the list of
// datasets. With one, it shows the screen of that dataset.
@customElement('sl-app')
class AppElement extends LitElement {
  static override styles = appStyles;

  @state() private readonly slug: string | null = currentSlug();
  // The name of the shown dataset, from the list of the install. It is null
  // until the list comes, or when the list does not come.
  @state() private datasetName: string | null = null;
  private readonly app = new ContextProvider(this, {
    context: appApi,
    initialValue: openAppApi()
  });
  // The state of the shown dataset, over one API from its slug. It goes to the
  // screens below. This is a provider, not `@provide`, because the field of
  // `@provide` cannot be null. The chooser has no dataset.
  private readonly provider = provideDataset(
    this,
    currentSlug(),
    this.app.value
  );

  override connectedCallback() {
    super.connectedCallback();
    reportView();
    preload(this.app.value, this.provider?.value ?? null);
    if (this.provider !== null) void this.loadName();
  }

  private async loadName() {
    try {
      const datasets = await openLifecycleApi().list();
      const listed = datasets.find((d) => d.slug === this.slug);
      this.datasetName = listed?.displayName ?? null;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
    }
  }

  // Settings renders before the dataset list comes. So it shows from the first
  // paint, and does not appear suddenly over a blank page.
  override render() {
    if (this.provider !== null) return this.renderDatasetView();
    return html`<sl-settings></sl-settings><sl-dataset-list></sl-dataset-list>`;
  }

  // The name goes to the Settings popover, next to its link back to the
  // chooser. The title of the window also names the dataset
  // (src/server/index.ts).
  private renderDatasetView() {
    return html`
      <sl-dataset-screen
        .datasetName=${this.datasetName ?? this.slug}
      ></sl-dataset-screen>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-app': AppElement;
  }
}

// The code below starts the page. It runs after the definition of sl-app.

// The Electrobun preload wraps these. It changes a URL write with ⌘ held (or
// just released) into a new window, which the app would open in the browser.
// The chart writes its URL on every card click and pan, so a ⌘-click would open
// a window. The own versions of the prototype are under the wrappers.
delete (history as Partial<History>).pushState;
delete (history as Partial<History>).replaceState;

trackFocusRings();
quietUnhandledKeys();
watchDrops();

// The app draws its own menus. The WebKit menu is only useful for copy and
// paste in a text field, so the app keeps it only there. The listener runs in
// the capture phase. A panel stops the bubble of a right-click (keepPointer),
// and the WebKit menu then showed in the panel.
window.addEventListener(
  'contextmenu',
  (e) => {
    const [target] = e.composedPath();
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    e.preventDefault();
  },
  { capture: true }
);
