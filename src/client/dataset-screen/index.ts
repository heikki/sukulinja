import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { PickEvent } from '@/client/common/components/person-search';
import type { GenerationsChangeEvent } from '@/client/common/components/settings';
import { RAIL_PX } from '@/client/common/components/side-dock';
import type {
  OpenChangeEvent,
  WidthChangeEvent
} from '@/client/common/components/side-dock';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import {
  detailsOpen,
  detailsWidth,
  setDetailsOpen,
  setDetailsWidth
} from '@/client/common/data/prefs/dock';
import { preferredGenerations } from '@/client/common/data/prefs/generations';
import { appState, busy } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { avatarHref } from '@/client/common/ui/avatars/cache';
import {
  PictureDrop,
  pictureDropStyles
} from '@/client/common/ui/picture-drop';

import '@/client/common/components/settings';
import './chart';
import './corner';
import './find-person';
import './person-panel';
import './photo-viewer';
import './scan-viewer';

import { crossed } from './person-panel/life';
import { datasetScreenStyles } from './styles';

// The screen of an open dataset. The person dock is at the left, and the chart
// fills the rest. A viewer covers the chart while it shows a source, an Image
// or a Photo. Search, the lists and Settings float in the top-right corner. A
// drop of pictures adds them as new Photos. The Photo viewer takes a drop on it
// for the shown Photo. The open Photos view takes each drop itself.
@customElement('sl-dataset-screen')
class DatasetScreenElement extends SignalWatcher(LitElement) {
  static override styles = [pictureDropStyles, datasetScreenStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) datasetName: string | null = null;

  @state() private gen = preferredGenerations();
  // Open or closed, as at the last visit. Its header or rail changes it.
  @state() private details = detailsOpen();
  @state() private detailsWidth = detailsWidth();

  // While the Photos view shows, only the view takes pictures. A pending change
  // in the Photo viewer refuses the drop, because the first new Photo opens
  // there.
  private readonly dropped = new PictureDrop(
    this,
    () =>
      !this.state.photos.viewing.get() &&
      this.state.photos.adding.get() === null &&
      !busy(this.state.photoViewer.mode.get()),
    (files) => {
      void this.state.photos.wait(files);
    }
  );

  private get persons() {
    return this.state.tree.people.get().persons;
  }

  // The chart shows a Root. Until then, there is no person for the dock.
  private chartShown() {
    const { loading, error, root } = this.state.chart;
    return error.get() === null && !loading.get() && root.get() !== null;
  }

  // Search, the lists (Volumes, Photos, Reminders, Changes) and Settings. They
  // float over the top-right corner of the chart, and over the row of the Scan
  // viewer while it covers the chart. They also show while the chart loads. So
  // the link back to the chooser (in Settings) is always there.
  private renderCorner() {
    return html`
      <div class="corner">
        <sl-find-person
          .persons=${this.persons}
          @pick=${(e: PickEvent) => {
            this.state.chart.select(e.detail.id);
          }}
        ></sl-find-person>
        <sl-corner></sl-corner>
        <sl-settings
          .generations=${this.gen}
          .datasetName=${this.datasetName}
          @generations-change=${(e: GenerationsChangeEvent) => {
            this.gen = e.detail;
          }}
        ></sl-settings>
      </div>
    `;
  }

  // The person of the dock: the person of the details in the panel. So the
  // header changes with the panel, not before it. Until details come, or after
  // a failed load, it is the Selected person.
  private dockPerson() {
    const id = this.state.selected.id.get();
    const selected = id === null ? undefined : this.persons.get(id);
    const { details, error } = this.state.selected;
    const shownId = details.get()?.id;
    if (shownId === undefined || error.get() !== null) return selected;
    return this.persons.get(shownId) ?? selected;
  }

  private renderDock() {
    if (!this.chartShown()) return nothing;
    const selected = this.dockPerson();
    const { mediaUrl } = this.state.api;
    const photo =
      selected === undefined ? null : avatarHref(selected, mediaUrl);
    const years = selected === undefined ? '' : formatDates(selected);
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
        ${
          selected === undefined
            ? nothing
            : html`<span slot="rail"
                >${formatName(selected)}
                ${
                  years === ''
                    ? nothing
                    : html`<span class="rail-years">${crossed(years)}</span>`
                }</span
              >`
        }
        <sl-person-header
          slot="header"
          .person=${selected ?? null}
          .photo=${photo}
        ></sl-person-header>
        <sl-person-panel ?docked=${this.details}></sl-person-panel>
      </sl-side-dock>
    `;
  }

  // The opening dock covers the chart up to its open width.
  private showRingedBeside() {
    this.renderRoot
      .querySelector('sl-chart')
      ?.showRingedBeside(this.detailsWidth - RAIL_PX);
  }

  // The viewers over the chart, while one shows a source, an Image or a Photo.
  // Both belong to the Selected person (ADR-0011). Only one is open at a time.
  private renderViewer() {
    if (!this.chartShown()) return nothing;
    if (this.state.viewer.opened.get() !== null) {
      return html`<sl-scan-viewer></sl-scan-viewer>`;
    }
    const photo = this.state.photoViewer.opened.get() !== null;
    return photo ? html`<sl-photo-viewer></sl-photo-viewer>` : nothing;
  }

  override render() {
    return html`
      <div class="main">
        ${this.renderDock()}
        <div class="chart-area">
          <sl-chart .gen=${this.gen}></sl-chart>
          ${this.renderViewer()}
        </div>
      </div>
      ${this.renderCorner()} ${this.dropped.renderHint('Drop to add photos')}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-dataset-screen': DatasetScreenElement;
  }
}
