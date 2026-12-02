import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { ApiError } from '@/client/dataset-api';
import type { LifecycleApi } from '@/client/dataset-api/lifecycle';
import { dialogStyles } from '@/client/dialog-styles';
import { formDialog, formDialogStyles } from '@/client/form-dialog';
import { formStyles } from '@/client/form-styles';
import { markModal } from '@/client/modals';
import { slugFromFilename } from '@/common/slug';
import type { DatasetInfo, Sex } from '@/common/types';

import { nameField, sexField } from '../person-form/fields';

// The start of a new dataset, as an alternative to an import. It asks for the
// name of the dataset, and the name and sex of its first person. The chart
// starts from that person. After the save, the app goes to the dataset. Cancel,
// Esc or a press outside send `closed`. The dialog refuses a name of another
// dataset, as the server does.
@customElement('sl-new-dataset')
class NewDatasetElement extends LitElement {
  static override styles = [formStyles, dialogStyles, formDialogStyles];

  @property({ attribute: false }) lifecycle!: LifecycleApi;
  // The existing datasets. Their names are in use.
  @property({ attribute: false }) datasets: DatasetInfo[] = [];

  @state() private name = '';
  @state() private given = '';
  @state() private surname = '';
  @state() private sex: Sex = 'M';
  @state() private saving = false;
  @state() private refused: string | null = null;

  constructor() {
    super();
    markModal(this);
  }

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLElement>('input')?.focus();
  }

  private close() {
    if (!this.saving) this.dispatchEvent(new Event('closed'));
  }

  // The reason that the name is not possible, before the request. It is null
  // for a possible name.
  private nameRefused() {
    const slug = slugFromFilename(this.name.trim());
    if (slug === '') return 'The name needs a letter or a digit.';
    const taken = this.datasets.find((d) => d.slug === slug);
    return taken === undefined
      ? null
      : `There's a dataset named ${taken.displayName} already.`;
  }

  private async create() {
    if (this.saving) return;
    const refused = this.nameRefused();
    if (refused !== null) {
      this.refused = refused;
      return;
    }
    this.saving = true;
    this.refused = null;
    try {
      const info = await this.lifecycle.create({
        name: this.name.trim(),
        given: this.given,
        surname: this.surname,
        sex: this.sex
      });
      window.location.assign(`/d/${info.slug}/`);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.refused = err.message;
    } finally {
      this.saving = false;
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close();
    else if (e.key === 'Enter' && !e.isComposing) void this.create();
  };

  override render() {
    return formDialog({
      title: 'New dataset',
      close: () => {
        this.close();
      },
      keydown: this.onKeyDown,
      fields: html`
        ${nameField('Name', 'e.g. Esimerkin suku', this.name, (v) => {
          this.name = v;
        })}
        <p>The first person, who the tree starts from:</p>
        ${nameField('Given names', 'e.g. Matti', this.given, (v) => {
          this.given = v;
        })}
        ${nameField('Surname', 'e.g. Esimerkki', this.surname, (v) => {
          this.surname = v;
        })}
        ${sexField(this.sex, (sex) => {
          this.sex = sex;
        })}
        ${
          this.refused === null
            ? nothing
            : html`<p class="error">${this.refused}</p>`
        }
      `,
      actions: html`
        <button
          ?disabled=${this.saving}
          @click=${() => {
            this.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${this.saving}
          @click=${() => {
            void this.create();
          }}
        >
          ${this.saving ? 'Creating…' : 'Create'}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-new-dataset': NewDatasetElement;
  }
}
