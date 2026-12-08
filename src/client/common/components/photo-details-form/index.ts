import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { fitHeight } from '@/client/common/ui/fit-height';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';
import { gedcomDate } from '@/shared/dates';
import type { PhotoRow, TypedPhotoDetails } from '@/shared/types';

import { fileSize, pixelSize } from './sizes';

import '@/client/common/components/line-field';

// The details of the Photo, for the fields of the form.
export function detailsOf(photo: PhotoRow): TypedPhotoDetails {
  return {
    title: photo.title,
    description: photo.description,
    date: photo.date === null ? '' : gedcomDate(photo.date),
    place: photo.place,
    origin: photo.origin
  };
}

type Field = keyof TypedPhotoDetails;

// All details of one Photo, in a modal over everything: its title, date, place
// and Origin, and its description (ADR-0044, ADR-0045, ADR-0047). The place
// suggests the `places` of the dataset, and the Origin suggests its `origins`.
// In the description, Enter adds a line and ⌘Enter saves. An empty field means
// no value. Save gives the details to `write`. Cancel, Esc and a press on the
// scrim send `closed`, and so does a done write. Under the fields, the size of
// the picture of `path` in pixels and the size of its file show. The person
// cannot change them.
@customElement('sl-photo-details-form')
class PhotoDetailsFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      dialog.dialog {
        width: min(30rem, calc(100vw - 2rem));
        max-width: none;
      }

      /* A field with lines keeps its label at the first line. */
      label.lines {
        align-items: start;
      }

      label.lines span {
        padding-top: 0.3rem;
      }

      /* The field grows with its text (fitHeight), up to a third of the
         window. */
      output {
        color: var(--muted);
      }

      textarea {
        display: block;
        width: 100%;
        box-sizing: border-box;
        min-height: 5rem;
        max-height: 33vh;
        padding: 0.25rem 0.4rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--fg);
        font: inherit;
        resize: none;
        overflow-y: auto;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) details: TypedPhotoDetails = {
    title: null,
    description: null,
    date: '',
    place: null,
    origin: null
  };

  // The stored file of the Photo, or null.
  @property({ attribute: false }) path: string | null = null;
  @property({ attribute: false }) places: readonly string[] = [];
  @property({ attribute: false }) origins: readonly string[] = [];

  @property({ attribute: false }) write!: (
    details: TypedPhotoDetails
  ) => Promise<unknown>;

  @state() private typed: Record<Field, string> = {
    title: '',
    description: '',
    date: '',
    place: '',
    origin: ''
  };

  @state() private pixels: { width: number; height: number } | null = null;
  @state() private bytes: number | null = null;

  constructor() {
    super();
    markModal(this);
  }

  // The picture loads again from the cache of the browser for its size. A
  // failure only leaves the size out.
  private measure(path: string) {
    const { api } = this.state;
    const img = new Image();
    img.addEventListener('load', () => {
      this.pixels = { width: img.naturalWidth, height: img.naturalHeight };
    });
    img.src = api.mediaUrl(path);
    void api
      .mediaBytes(path)
      .catch(() => null)
      .then((bytes) => {
        this.bytes = bytes;
      });
  }

  override connectedCallback() {
    super.connectedCallback();
    const { title, description, date, place, origin } = this.details;
    this.typed = {
      title: title ?? '',
      description: description ?? '',
      date,
      place: place ?? '',
      origin: origin ?? ''
    };
    if (this.path !== null) this.measure(this.path);
  }

  private renderSize() {
    const parts = [
      this.pixels === null ? null : pixelSize(this.pixels),
      this.bytes === null ? null : fileSize(this.bytes)
    ].filter((t) => t !== null);
    if (parts.length === 0) return nothing;
    return html`<label>
      <span>Size</span>
      <output>${parts.join(' · ')}</output>
    </label>`;
  }

  // The dialog opens in a microtask (formDialog). The description has no
  // height before that, so the first fit comes after the open.
  override firstUpdated() {
    queueMicrotask(() => {
      fitHeight(this.renderRoot);
      this.renderRoot.querySelector('input')?.focus();
    });
  }

  override updated() {
    fitHeight(this.renderRoot);
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private set(field: Field) {
    return (e: Event) => {
      const { value } = e.target as HTMLInputElement;
      this.typed = { ...this.typed, [field]: value };
    };
  }

  private async save() {
    const kept = (field: Field) => {
      const text = this.typed[field].trim();
      return text === '' ? null : text;
    };
    const saved = await this.asking.run(() =>
      this.write({
        title: kept('title'),
        description: kept('description'),
        date: this.typed.date.trim(),
        place: kept('place'),
        origin: kept('origin')
      })
    );
    if (saved) this.close();
  }

  private renderInput(field: Field, label: string, placeholder: string) {
    return html`<label>
      <span>${label}</span>
      <input
        type="text"
        autocomplete="off"
        placeholder=${placeholder}
        .value=${this.typed[field]}
        @input=${this.set(field)}
      />
    </label>`;
  }

  private renderLines(
    field: Field,
    label: string,
    placeholder: string,
    suggestions: readonly string[]
  ) {
    return html`<label class="lines">
      <span>${label}</span>
      <sl-line-field
        label=${label}
        placeholder=${placeholder}
        .value=${this.typed[field]}
        .suggestions=${suggestions}
        @input=${this.set(field)}
      ></sl-line-field>
    </label>`;
  }

  override render() {
    const { busy, refused } = this.asking;
    return formDialog({
      title: 'Details of the photo',
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      enterSaves: (e) =>
        !(e.target instanceof HTMLTextAreaElement) || e.metaKey || e.ctrlKey,
      fields: html`
        ${this.renderInput(
          'title',
          'Title',
          "For example, Grandma's 50th birthday"
        )}
        ${this.renderInput('date', 'Date', 'e.g. 3.3.1937, n. 1937 or 1935–1940')}
        ${this.renderLines('place', 'Place', 'e.g. Haukivuori', this.places)}
        ${this.renderLines(
          'origin',
          'Origin',
          "e.g. Uncle's photo album",
          this.origins
        )}
        <label class="lines">
          <span>Description</span>
          <textarea
            .value=${this.typed.description}
            @input=${this.set('description')}
          ></textarea>
        </label>
        ${this.renderSize()}
        ${refused === null ? nothing : html`<p class="error">${refused}</p>`}
      `,
      actions: html`
        <button
          ?disabled=${busy}
          @click=${() => {
            this.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${busy}
          @click=${() => {
            void this.save();
          }}
        >
          ${busy ? 'Saving…' : 'Save'}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-details-form': PhotoDetailsFormElement;
  }
}
