import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { nameField } from '@/client/common/components/person-form/fields';
import { ApiError } from '@/client/common/data/dataset-api';
import type { LifecycleApi } from '@/client/common/data/dataset-api/lifecycle';
import { moveViewer } from '@/client/common/state/viewer-memory';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';
import { slugFromFilename } from '@/shared/slug';
import type { DatasetInfo } from '@/shared/types';

function people(n: number) {
  return n === 1 ? '1 person' : `${n} people`;
}

export type Naming = 'duplicate' | 'rename';

const COPY = {
  duplicate: {
    title: 'Duplicate dataset',
    step: 'Duplicate',
    busy: 'Duplicating…',
    start: (d: DatasetInfo) => `${d.displayName} copy`
  },
  rename: {
    title: 'Rename dataset',
    step: 'Rename',
    busy: 'Renaming…',
    start: (d: DatasetInfo) => d.displayName
  }
};

// It asks for a new name of the dataset, to duplicate or to rename it. A
// duplicate is a copy of the whole dataset with its UIDs. When the server has
// saved the change, the dialog sends `done`. Cancel, Esc or a press outside send `closed`. The dialog refuses a
// name of another dataset, as the server does.
@customElement('sl-name-dataset')
class NameDatasetElement extends LitElement {
  static override styles = [formStyles, dialogStyles, formDialogStyles];

  @property({ attribute: false }) lifecycle!: LifecycleApi;
  @property({ attribute: false }) datasets: DatasetInfo[] = [];
  @property({ attribute: false }) target!: DatasetInfo;
  @property({ attribute: false }) naming: Naming = 'rename';

  @state() private name = '';
  @state() private saving = false;
  @state() private refused: string | null = null;

  constructor() {
    super();
    markModal(this);
  }

  override willUpdate() {
    if (!this.hasUpdated) this.name = COPY[this.naming].start(this.target);
  }

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLInputElement>('input')?.select();
  }

  private close() {
    if (!this.saving) this.dispatchEvent(new Event('closed'));
  }

  // A rename can keep the slug of the dataset itself, for example in a change
  // of case.
  private nameRefused() {
    const slug = slugFromFilename(this.name.trim());
    if (slug === '') return 'The name needs a letter or a digit.';
    const self = this.naming === 'rename' ? this.target.slug : null;
    const taken = this.datasets.find((d) => d.slug === slug && slug !== self);
    return taken === undefined
      ? null
      : `There's a dataset named ${taken.displayName} already.`;
  }

  private async save() {
    if (this.saving) return;
    const refused = this.nameRefused();
    if (refused !== null) {
      this.refused = refused;
      return;
    }
    this.saving = true;
    this.refused = null;
    const { slug } = this.target;
    try {
      if (this.naming === 'duplicate') {
        await this.lifecycle.duplicate(slug, this.name.trim());
      } else {
        const info = await this.lifecycle.rename(slug, this.name.trim());
        moveViewer(slug, info.slug);
      }
      this.saving = false;
      this.dispatchEvent(new Event('done'));
    } catch (err) {
      this.saving = false;
      if (!(err instanceof ApiError)) throw err;
      this.refused = err.message;
    }
  }

  override render() {
    const copy = COPY[this.naming];
    return formDialog({
      title: copy.title,
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      fields: html`
        ${nameField('Name', 'e.g. Esimerkin suku', this.name, (v) => {
          this.name = v;
        })}
        ${
          this.naming === 'duplicate'
            ? html`<p>
                Copies all of ${this.target.displayName}: its
                ${people(this.target.personCount)}, photos and sources.
              </p>`
            : nothing
        }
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
            void this.save();
          }}
        >
          ${this.saving ? copy.busy : copy.step}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-name-dataset': NameDatasetElement;
  }
}
