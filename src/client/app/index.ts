import { ContextProvider } from '@lit/context';
import { html, LitElement } from 'lit';
import type { ReactiveElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import '@/client/shared/components/settings';
import './dataset-list';
import './dataset-screen';

import { currentSlug } from '@/client/shared/data/current-slug';
import { ApiError, openDatasetApi } from '@/client/shared/data/dataset-api';
import { openAppApi } from '@/client/shared/data/dataset-api/app';
import type { AppApi } from '@/client/shared/data/dataset-api/app';
import { openLifecycleApi } from '@/client/shared/data/dataset-api/lifecycle';
import { reportView } from '@/client/shared/data/last-view';
import { appApi, appState, openAppState } from '@/client/shared/state';

import { preload } from './preload';
import { appStyles } from './styles';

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
  const state = openAppState(openDatasetApi(slug), app);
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
