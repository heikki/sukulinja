import { html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { ApiError } from '@/client/common/data/dataset-api';
import { openLifecycleApi } from '@/client/common/data/dataset-api/lifecycle';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { targetOf } from '@/client/common/ui/event-target';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { DatasetInfo } from '@/shared/types';

import './import-dataset';
import './name-dataset';
import type { Naming } from './name-dataset';
import './new-dataset';

import { confirmDialog, errorNote, runAction } from './dialogs';
import type { Confirming, DatasetAction } from './dialogs';
import { EXPORT_FORMAT, exportDataset } from './exports';
import type { ExportNote } from './exports';
import { menuButton, renderRowMenu } from './row-menu';
import type { RowMenu, RowMenuActions } from './row-menu';
import { datasetListStyles } from './styles';

function renderLink(d: DatasetInfo) {
  return html`
    <a href=${`/d/${d.slug}/`}>
      <span class="name">${d.displayName}</span>
      <span class="muted">
        ${d.personCount} people · ${d.familyCount} families
      </span>
    </a>
  `;
}

// A database that does not open: from an older version that the migrations do
// not reach (ADR-0018), or from a newer version.
function renderOutdated(d: DatasetInfo) {
  return html`
    <div class="outdated">
      <span class="name">${d.displayName}</span>
      <span class="muted">
        ${d.outdated === 'newer' ? 'Made by a newer version.' : 'Made by an older version.'}
      </span>
    </div>
  `;
}

// The first page of the app. It lists the datasets of the install. From it, the
// person opens, makes, imports, exports and deletes a dataset.
@customElement('sl-dataset-list')
class DatasetListElement extends LitElement {
  static override styles = [focusRingStyles, dialogStyles, datasetListStyles];

  private readonly lifecycle = openLifecycleApi();

  @state() private datasets: DatasetInfo[] | null = null;
  @state() private datasetsError: string | null = null;
  @state() private pendingImport: File | null = null;

  @state() private menu: RowMenu | null = null;
  @state() private exporting: string | null = null;
  @state() private exportNote: ExportNote | null = null;
  @state() private creating = false;
  @state() private confirming: Confirming | null = null;
  @state() private naming: { naming: Naming; dataset: DatasetInfo } | null =
    null;

  override connectedCallback() {
    super.connectedCallback();
    void this.loadDatasets();
  }

  private async loadDatasets() {
    try {
      this.datasets = await this.lifecycle.list();
      this.datasetsError = null;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.datasetsError = err.message;
    }
  }

  // A GEDCOM cannot bring its local media, but the server still downloads
  // MyHeritage photos. A GEDZIP has its media.
  private readonly onImportFileClick = () => {
    this.renderRoot.querySelector<HTMLInputElement>('#file-input')?.click();
  };

  private readonly onFileChange = (e: Event) => {
    const input = targetOf(e, HTMLInputElement);
    const file = input.files?.[0];
    input.value = '';
    if (file === undefined) return;
    this.pendingImport = file;
  };

  private readonly exportAs = async (dataset: DatasetInfo) => {
    if (this.exporting !== null) return;
    const { name } = EXPORT_FORMAT;
    this.exporting = `Exporting ${dataset.displayName} as ${name}…`;
    this.exportNote = null;
    try {
      this.exportNote = await exportDataset(this.lifecycle, dataset);
    } finally {
      this.exporting = null;
    }
  };

  private renderExportNote() {
    if (this.exporting !== null) {
      return html`<p class="export-note">${this.exporting}</p>`;
    }
    const note = this.exportNote;
    if (note === null) return nothing;
    return note.ok
      ? html`<p class="export-note">${note.text}</p>`
      : errorNote('Export failed', note.text);
  }

  private readonly menuActions: RowMenuActions = {
    rename: (dataset) => {
      this.naming = { naming: 'rename', dataset };
    },
    duplicate: (dataset) => {
      this.naming = { naming: 'duplicate', dataset };
    },
    export: (d) => {
      void this.exportAs(d);
    },
    delete: (d) => {
      this.request('delete', d);
    }
  };

  private readonly setMenu = (menu: RowMenu | null) => {
    this.menu = menu;
  };

  private readonly request = (action: DatasetAction, dataset: DatasetInfo) => {
    this.confirming = { action, dataset, busy: false, error: null };
  };

  private readonly cancelConfirm = () => {
    if (this.confirming?.busy !== false) return;
    this.confirming = null;
  };

  private readonly runConfirmed = async () => {
    const c = this.confirming;
    if (c === null) return;
    this.confirming = { ...c, busy: true, error: null };
    const error = await runAction(this.lifecycle, c);
    if (error !== null) {
      this.confirming = { ...c, busy: false, error };
      return;
    }
    this.confirming = null;
    await this.loadDatasets();
  };

  private renderImportButton() {
    return html`
      <div class="import-actions">
        <button
          class="import"
          @click=${() => {
            this.creating = true;
          }}
        >
          New dataset…
        </button>
        <button class="import" @click=${this.onImportFileClick}>
          Import GEDCOM
        </button>
      </div>
    `;
  }

  override render() {
    return html`
      <input
        id="file-input"
        type="file"
        accept=".ged,.gedcom,.gdz"
        hidden
        @change=${this.onFileChange}
      />
      ${this.renderLanding()}
      ${renderRowMenu(this.menu, this.menuActions, () => {
        this.setMenu(null);
      })}
      ${
        this.pendingImport === null
          ? nothing
          : html`<sl-import-dataset
              .lifecycle=${this.lifecycle}
              .datasets=${this.datasets ?? []}
              .file=${this.pendingImport}
              @closed=${() => {
                this.pendingImport = null;
              }}
            ></sl-import-dataset>`
      }
      ${
        this.creating
          ? html`<sl-new-dataset
              .lifecycle=${this.lifecycle}
              .datasets=${this.datasets ?? []}
              @closed=${() => {
                this.creating = false;
              }}
            ></sl-new-dataset>`
          : nothing
      }
      ${this.renderNaming()}
      ${
        this.confirming === null
          ? nothing
          : confirmDialog(this.confirming, {
              cancel: this.cancelConfirm,
              confirm: () => {
                void this.runConfirmed();
              }
            })
      }
    `;
  }

  private renderNaming() {
    const n = this.naming;
    if (n === null) return nothing;
    return html`<sl-name-dataset
      .lifecycle=${this.lifecycle}
      .datasets=${this.datasets ?? []}
      .target=${n.dataset}
      .naming=${n.naming}
      @closed=${() => {
        this.naming = null;
      }}
      @done=${() => {
        this.naming = null;
        void this.loadDatasets();
      }}
    ></sl-name-dataset>`;
  }

  private renderLanding() {
    if (this.datasetsError !== null) {
      return html`<div class="center">
        <p>Couldn't load: ${this.datasetsError}</p>
      </div>`;
    }
    if (this.datasets === null) return nothing;
    if (this.datasets.length === 0) return this.renderEmpty();
    return this.renderChooser();
  }

  private renderEmpty() {
    return html`
      <div class="center">
        <h2>No datasets yet</h2>
        <p>
          Start a new tree from its first person, or import a GEDCOM file, or a
          GEDZIP with its photos.
        </p>
        ${this.renderImportButton()}
      </div>
    `;
  }

  private renderChooser() {
    return html`
      <div class="page">
        <div class="page-head">
          <h2>Datasets</h2>
          ${this.renderImportButton()}
        </div>
        ${this.renderExportNote()}
        <ul class="chooser">
          ${this.datasets!.map(
            (d) => html`
              <li>
                ${d.outdated === null ? renderLink(d) : renderOutdated(d)}
                <div class="row-actions">
                  ${menuButton(d, this.menu, this, this.setMenu)}
                </div>
              </li>
            `
          )}
        </ul>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-dataset-list': DatasetListElement;
  }
}
