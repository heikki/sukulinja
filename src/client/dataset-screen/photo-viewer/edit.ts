import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';

import {
  controlStyles,
  editActionsStyles,
  footBarStyles
} from '@/client/common/components/box-stage/styles';
import { Asking } from '@/client/common/data/asking';
import { formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type {
  AppState,
  NewVersion,
  PendingTag,
  PhotoAction
} from '@/client/common/state';
import { actionStyles } from '@/client/common/ui/dialog-styles';
import { keepPointer } from '@/client/common/ui/keep-pointer';
import type { PhotoMatch } from '@/shared/types';

// This table gives the start of the message for a refused write that saves at
// once.
const FAILED: Record<PhotoAction, string> = {
  portrait: "Couldn't use it as the portrait",
  relate: "Couldn't add the related person",
  unrelate: "Couldn't remove the person from the photo"
};

// The bar at the foot of the Photo while a Tag is pending: its person, Cancel
// and Save. The reason for a refused save shows next to it. The reason for a
// refused portrait choice, add or removal of a related person shows with OK.
// While the app compares a new version of the Photo, the bar tells so. A match
// that is not sure shows with Cancel and Replace (ADR-0048). Pointer and wheel
// input stays here, so a press does not pan.
@customElement('sl-photo-edit')
class PhotoEditElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    footBarStyles,
    editActionsStyles,
    actionStyles,
    css`
      :host {
        gap: 0.75rem;
        padding: 0.35rem 0.5rem 0.35rem 0.75rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  override connectedCallback() {
    super.connectedCallback();
    keepPointer(this);
  }

  private get viewer() {
    return this.state.photoViewer;
  }

  private nameOf(personId: number) {
    const person = this.state.tree.people.get().persons.get(personId);
    return person === undefined ? 'someone' : formatName(person);
  }

  private async save() {
    await this.asking.run(async () => {
      await this.viewer.save();
    });
  }

  private cancel() {
    this.asking.forget();
    this.viewer.cancel();
  }

  private renderActions(go: string, going: string, kind: 'primary' | 'danger') {
    return html`<div class="actions">
      <button
        ?disabled=${this.asking.busy}
        @click=${() => {
          this.cancel();
        }}
      >
        Cancel
      </button>
      <button
        class=${kind}
        ?disabled=${this.asking.busy}
        @click=${() => {
          void this.save();
        }}
      >
        ${this.asking.busy ? going : go}
      </button>
    </div>`;
  }

  // What the person must know before the replace.
  private versionNote(match: PhotoMatch) {
    const boxed = new Set(
      (this.viewer.opened.get()?.people ?? [])
        .filter((p) => p.box !== null)
        .map((p) => p.personId)
    );
    const lost = match.people.filter(
      (p) => p.box === null && boxed.has(p.personId)
    ).length;
    const outside =
      lost === 0
        ? ''
        : lost === 1
          ? ' One tag falls outside it.'
          : ` ${lost} tags fall outside it.`;
    return match.match === 'other'
      ? `The new version seems to be another picture.${outside}`
      : `Check the boxes on the new version.${outside}`;
  }

  private renderVersion(version: NewVersion) {
    if ('comparing' in version) {
      return html`<p>Comparing with ${version.comparing}…</p>
        <div class="actions">
          <button
            @click=${() => {
              this.cancel();
            }}
          >
            Cancel
          </button>
        </div>`;
    }
    if ('refused' in version) {
      return html`<p class="refused">
          Couldn't replace the photo: ${version.refused}
        </p>
        <div class="actions">
          <button
            @click=${() => {
              this.cancel();
            }}
          >
            OK
          </button>
        </div>`;
    }
    return html`<p>${this.versionNote(version.match)}</p>
      ${this.renderActions('Replace', 'Replacing…', 'primary')}`;
  }

  private renderTag(pending: PendingTag) {
    const refused =
      this.asking.refused === null
        ? nothing
        : html`<p class="refused">${this.asking.refused}</p>`;
    const name = this.nameOf(pending.personId);
    return html`
      <p>
        ${pending.moving ? `Editing the box of ${name}` : `Tagging ${name}`}
      </p>
      ${refused} ${this.renderActions('Save', 'Saving…', 'primary')}
    `;
  }

  override render() {
    const mode = this.viewer.mode.get();
    switch (mode?.kind) {
      case 'version':
        return this.renderVersion(mode.version);
      case 'tagging':
        return this.renderTag(mode.tag);
      case 'refused':
        return html`
          <p class="refused">${FAILED[mode.action]}: ${mode.reason}</p>
          <div class="actions">
            <button
              @click=${() => {
                this.cancel();
              }}
            >
              OK
            </button>
          </div>
        `;
      default:
        return nothing;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-edit': PhotoEditElement;
  }
}
