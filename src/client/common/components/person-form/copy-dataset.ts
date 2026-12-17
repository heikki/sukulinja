import { consume } from '@lit/context';
import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';

import { nameField } from './fields';

// It asks for the name and tells what goes. After the copy, the app goes to the
// dataset. Cancel or Esc send `closed`.
@customElement('sl-copy-dataset')
class CopyDatasetElement extends LitElement {
  static override styles = [
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      .dialog .form p.error {
        margin: 0.5rem 0 0;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  constructor() {
    super();
    markModal(this);
  }

  @property({ attribute: false }) personIds: number[] = [];

  @state() private name = '';

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLElement>('input')?.focus();
  }

  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private async copy() {
    if (this.name.trim() === '') return;
    await this.asking.run(async () => {
      const info = await this.state.api.copyToNewDataset({
        name: this.name.trim(),
        personIds: this.personIds
      });
      window.location.assign(`/d/${info.slug}/`);
    });
  }

  override render() {
    const n = this.personIds.length;
    return formDialog({
      title: 'New dataset from the chart',
      close: () => {
        this.close();
      },
      save: () => {
        void this.copy();
      },
      asking: this.asking,
      step: { label: 'Copy', busy: 'Copying…' },
      ready: this.name.trim() !== '',
      fields: html`
        ${nameField('Name', 'e.g. Esimerkin suku', this.name, (v) => {
          this.name = v;
        })}
        <p>
          Copies the ${n === 1 ? 'person' : `${n} people`} on the chart, with
          their Facts, sources and photos. Reminders and Changes stay here, and
          this dataset stays as it is.
        </p>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-copy-dataset': CopyDatasetElement;
  }
}
