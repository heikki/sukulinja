import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { nameField } from '@/client/common/components/person-form/fields';
import { ApiError } from '@/client/common/data/dataset-api';
import type { LifecycleApi } from '@/client/common/data/dataset-api/lifecycle';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';
import { slugFromFilename, withoutExtension } from '@/shared/slug';
import type { DatasetInfo } from '@/shared/types';

// It asks for the name of a dataset from a GEDCOM or GEDZIP file, and imports
// the file. The name starts as the file name. During the import, the dialog
// shows the progress. After the import, the app goes to the new dataset.
// Cancel or Esc send `closed`, except during the import.
@customElement('sl-import-dataset')
class ImportDatasetElement extends LitElement {
  static override styles = [
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      .dialog .form p strong {
        color: var(--fg);
      }

      /* A long failure, such as a path, wraps at any character and scrolls. */
      .dialog .form p.error {
        max-height: 6.5rem;
        overflow-y: auto;
        overflow-wrap: anywhere;
        -webkit-user-select: text;
      }

      /* One line, so the dialog keeps its height while the progress changes. */
      .dialog .form p.status {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    `
  ];

  @property({ attribute: false }) lifecycle!: LifecycleApi;
  @property({ attribute: false }) datasets: DatasetInfo[] = [];
  @property({ attribute: false }) file!: File;

  @state() private name = '';
  @state() private importing = false;
  @state() private status: string | null = null;
  @state() private failed: string | null = null;

  constructor() {
    super();
    markModal(this);
  }

  override willUpdate() {
    if (!this.hasUpdated) this.name = withoutExtension(this.file.name);
  }

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLInputElement>('input')?.select();
  }

  private close() {
    if (!this.importing) this.dispatchEvent(new Event('closed'));
  }

  // Names with the same slug share a folder, and an import only makes a new
  // dataset (ADR-0021). So the dialog refuses a name that is in use.
  private taken() {
    const slug = slugFromFilename(this.name.trim());
    return this.datasets.find((d) => d.slug === slug);
  }

  // The server keeps the name for display and makes the slug from it. A name
  // that gives an empty slug (for example, only punctuation) stops here.
  private refused() {
    return (
      slugFromFilename(this.name.trim()) === '' || this.taken() !== undefined
    );
  }

  private async import() {
    if (this.importing || this.refused()) return;
    this.importing = true;
    this.status = 'Uploading…';
    this.failed = null;
    try {
      const info = await this.lifecycle.importFile(
        { file: this.file, name: this.name.trim() },
        {
          progress: (message) => {
            this.status = message;
          }
        }
      );
      // The dialog stays busy until the new page shows. So a second press
      // cannot start the same import again.
      window.location.assign(`/d/${info.slug}/`);
    } catch (err) {
      this.importing = false;
      this.status = null;
      if (!(err instanceof ApiError)) throw err;
      this.failed = err.message;
    }
  }

  // During the import, a change of the name does nothing. So the dialog does
  // not check the name then.
  private renderNotes() {
    const taken = this.importing ? undefined : this.taken();
    return html`
      ${
        taken === undefined
          ? nothing
          : html`<p>
              There's a dataset named <strong>${taken.displayName}</strong>
              already. Import this under another name.
            </p>`
      }
      ${this.status === null ? nothing : html`<p class="status">${this.status}</p>`}
      ${
        this.failed === null
          ? nothing
          : html`<p class="error">Import failed: ${this.failed}</p>`
      }
    `;
  }

  override render() {
    return formDialog({
      title: `Import ${this.file.name}`,
      close: () => {
        this.close();
      },
      save: () => {
        void this.import();
      },
      fields: html`
        ${nameField('Name', 'e.g. Esimerkin suku', this.name, (v) => {
          this.name = v;
        })}
        ${this.renderNotes()}
      `,
      actions: html`
        <button
          ?disabled=${this.importing}
          @click=${() => {
            this.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${this.importing || this.refused()}
          @click=${() => {
            void this.import();
          }}
        >
          ${this.importing ? 'Importing…' : 'Import'}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-import-dataset': ImportDatasetElement;
  }
}
