import { computed, SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import {
  bySeries,
  SERIES,
  seriesName,
  volumeCode,
  yearsText
} from '@/client/common/data/volume-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { openVolumePicker } from '@/client/common/state/corner/volume-picker';
import type { VolumePicker } from '@/client/common/state/corner/volume-picker';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { keepPointer } from '@/client/common/ui/keep-pointer';
import { markModal } from '@/client/common/ui/modals';
import type {
  BookKind,
  ChurchBookArchive,
  ChurchBookVolume,
  SuggestedVolume
} from '@/shared/types';

import { fitLines } from './fits';
import { volumePickerStyles } from './picker-styles';

import '@/client/common/components/archive-search';

export interface VolumeOpen {
  volumeId: string;
  label: string;
}

// The Volume picker, a modal over the window.
//
// - The parishes are down its side: the parishes of the dataset first, then the
//   other parishes of the install, then a search in Astia for another parish.
// - On top are the Volumes that fit the Selected person: each of their Expected
//   entries with the Volumes that it fits.
// - Then come the Volumes of the parish by series, one series under the other.
// - A button puts a Volume on the Book list. Then the picker tells the Volumes
//   state to load its view again. Any Volume can open (`open-volume`).
// - A pick of a parish scrolls its Volumes to the top.
// - Esc, the close button or a press outside send `close`.
// - From the Scan viewer (`shown`), it opens on the parish and series of the
//   shown Volume, with the Volume marked. For the reference of a source
//   (`citationId`), the Volumes that the reference fits are on top, in place of
//   the Volumes of the person.
// - Its pointer events stay here. Over the Scan viewer, a wheel turn then
//   scrolls the picker and does not zoom the scan.
@customElement('sl-volume-picker')
class VolumePickerElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, volumePickerStyles];

  @property() heading = 'Add volumes';
  @property() subtitle = "to this tree's list, or open one straight away";

  @property({ attribute: false }) shown: {
    volumeId: string | null;
    archive: string | null;
  } | null = null;
  @property({ attribute: false }) citationId: number | null = null;

  @query('dialog') private readonly dialog!: HTMLDialogElement;
  @query('section.parish') private readonly parishSection!: HTMLElement | null;

  // A parish pick from the side. Its Volumes scroll to the top after they show,
  // past the fits of the Selected person.
  private scrollToParish = false;

  @consume({ context: appState }) private readonly state!: AppState;

  // The element makes this state when it first connects.
  private picker!: VolumePicker;
  private made = false;

  private readonly fitLines = computed(() =>
    fitLines(this.picker.fits.get()?.found ?? [])
  );

  @state() private finding = false;

  private readonly adding = new Asking(this);

  constructor() {
    super();
    markModal(this);
    keepPointer(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    // A connect after a move in the DOM keeps the shown parish.
    if (this.made) return;
    this.made = true;
    const { api, app, volumes } = this.state;
    this.picker = openVolumePicker(
      {
        api,
        app,
        listed: () => {
          void volumes.load();
        }
      },
      {
        // The Scan viewer can give the archive after the element opens.
        archive: () => this.shown?.archive ?? null,
        citationId: this.citationId
      }
    );
  }

  override firstUpdated() {
    this.dialog.showModal();
  }

  override updated() {
    if (!this.scrollToParish || this.picker.volumes.get() === null) return;
    this.scrollToParish = false;
    this.parishSection?.scrollIntoView({ block: 'start' });
  }

  // The update reads the Selected person. The write of the fits waits for a
  // microtask, because a signal write during the update renders again.
  override willUpdate() {
    if (this.citationId !== null) return;
    const id = this.state.selected.id.get();
    queueMicrotask(() => {
      this.picker.fitsOf(id);
    });
  }

  private async addFound(archive: ChurchBookArchive) {
    await this.adding.run(async () => {
      await this.picker.addParish(archive);
      this.finding = false;
    });
  }

  private async removeParish(parish: ChurchBookArchive) {
    await this.adding.run(async () => {
      await this.picker.removeParish(parish);
    });
  }

  private async list(volumeId: string, archiveId: string) {
    await this.adding.run(async () => {
      await this.picker.list(volumeId, archiveId);
    });
  }

  private open(volumeId: string, label: string) {
    this.dispatchEvent(
      new CustomEvent('open-volume', { detail: { volumeId, label } })
    );
  }

  private close() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  // Esc closes only the picker, not the corner panel under it. The picker marks
  // it as handled. Else WKWebView sends it to macOS, which beeps.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.close();
  };

  // A press on the backdrop goes to the dialog itself.
  private readonly onClick = (e: MouseEvent) => {
    if (e.target === this.dialog) this.close();
  };

  private renderAdd(volumeId: string, archiveId: string, label: string) {
    // The removal from the list is in the Volumes tab, which shows the
    // Citations of the Volume.
    if (this.picker.listed.get().has(volumeId)) {
      return html`<button
        class="ghost act"
        disabled
        title="On this tree's list"
        aria-label="${label} added"
      >
        Added
      </button>`;
    }
    return html`<button
      class="ghost act"
      aria-label="Add ${label}"
      ?disabled=${this.adding.busy}
      @click=${() => {
        void this.list(volumeId, archiveId);
      }}
    >
      Add
    </button>`;
  }

  private renderSuggested(v: SuggestedVolume, kind: BookKind) {
    return html`<span class="row">
      <span class="name">
        ${volumeCode(v.label)} ${seriesName(kind)}
        <span class="muted">${yearsText(v.years)}</span>
        ${v.near ? nothing : html`<span class="muted">· ${v.parish}</span>`}
      </span>
      ${this.renderOpen(v.id, v.label)}
      ${this.renderAdd(v.id, v.archiveId, v.label)}
    </span>`;
  }

  private renderReferenceFits() {
    const fits = this.picker.referenceFits.get();
    return html`<section class="fits" aria-label="Fits the reference">
      <h3>Fits the reference</h3>
      ${
        fits === null
          ? html`<span class="muted">Finding them…</span>`
          : fits.length === 0
            ? html`<span class="muted">None it dates.</span>`
            : fits.map(
                (v) =>
                  html`<span class="row">
                    <span class="name">
                      ${volumeCode(v.label)}
                      <span class="muted">${yearsText(v.years)}</span>
                    </span>
                    ${this.renderOpen(v.id, v.label)}
                  </span>`
              )
      }
    </section>`;
  }

  private renderOpen(volumeId: string, label: string) {
    if (volumeId === this.shown?.volumeId) {
      return html`<button class="ghost act" disabled title="In the Scan viewer">
        Shown
      </button>`;
    }
    return html`<button
      class="ghost act"
      aria-label="Open ${label}"
      @click=${() => {
        this.open(volumeId, label);
      }}
    >
      Open
    </button>`;
  }

  private renderFits() {
    if (this.citationId !== null) return this.renderReferenceFits();
    const fits = this.picker.fits.get();
    if (fits === null) return nothing;
    // Until the fits come, the section says that nothing fits.
    const lines = this.fitLines.get();
    const name =
      this.state.selected.details.get()?.name ?? 'the Selected person';
    return html`<section class="fits" aria-label="Fits ${name}">
      <h3>Fits ${name}</h3>
      ${
        lines.length === 0
          ? html`<span class="muted">Nothing their Facts date.</span>`
          : lines.map(
              (line) =>
                html`<div class="fit">
                  <span class="why">${line.why}</span>
                  <div>
                    ${
                      line.none === null
                        ? line.suggestion.volumes.map((v) =>
                            this.renderSuggested(
                              v,
                              line.suggestion.expected.kind
                            )
                          )
                        : html`<span class="muted">${line.none}</span>`
                    }
                  </div>
                </div>`
            )
      }
    </section>`;
  }

  private renderParishButton(p: ChurchBookArchive) {
    return html`<button
      class="parish"
      aria-current=${p.archiveId === this.picker.parish.get()?.archiveId ? 'true' : 'false'}
      @click=${() => {
        this.scrollToParish = true;
        this.picker.pick(p);
        this.requestUpdate();
      }}
    >
      ${p.title}
    </button>`;
  }

  private renderParishes() {
    const own = this.picker.own.get();
    const others = this.picker.others.get();
    return html`<aside aria-label="Parishes">
      ${
        !Array.isArray(own) || own.length === 0
          ? nothing
          : html`<h3>This tree's</h3>
              ${own.map((p) => this.renderParishButton(p))}`
      }
      ${
        others.length === 0
          ? nothing
          : html`<h3>Other parishes</h3>
              ${others.map((p) => this.renderParishButton(p))}`
      }
      ${
        this.finding
          ? html`<sl-archive-search
              label="Parish in Astia"
              ?busy=${this.adding.busy}
              .error=${this.adding.refused}
              @archive-chosen=${(e: CustomEvent<ChurchBookArchive>) => {
                void this.addFound(e.detail);
              }}
              @cancel=${() => {
                this.finding = false;
              }}
            ></sl-archive-search>`
          : html`<button
              class="find"
              @click=${() => {
                this.finding = true;
                this.adding.forget();
              }}
            >
              + Find a parish in Astia
            </button>`
      }
    </aside>`;
  }

  // Only for another parish of the install, because the sources of this tree
  // cite the parishes of this tree.
  private renderRemove() {
    const parish = this.picker.parish.get();
    if (
      !this.picker.others.get().some((p) => p.archiveId === parish?.archiveId)
    ) {
      return nothing;
    }
    return html`<button
      class="ghost"
      ?disabled=${this.adding.busy}
      @click=${() => {
        void this.removeParish(parish!);
      }}
    >
      Remove parish
    </button>`;
  }

  private renderHead() {
    return html`<div class="head">
      <span class="title">${this.picker.parish.get()?.title}</span>
      ${this.renderRemove()}
    </div>`;
  }

  private renderVolume(v: ChurchBookVolume, archiveId: string) {
    return html`<div class="row">
      <span class="name ${v.digitized ? '' : 'muted'}">
        <span class="code">${volumeCode(v.label)}</span>
        <span class="muted">${yearsText(v.years)}</span>
      </span>
      ${
        v.digitized
          ? html`${v.sshy === null ? nothing : html`<span class="on">SSHY</span>`}
            ${this.renderOpen(v.id, v.label)}
            ${this.renderAdd(v.id, archiveId, v.label)}`
          : html`<span class="on">Not digitized</span>`
      }
    </div>`;
  }

  private renderVolumes() {
    const volumes = this.picker.volumes.get();
    const parish = this.picker.parish.get();
    if (parish === null) {
      return html`<p class="muted">Find a parish in Astia to begin.</p>`;
    }
    if (volumes === null) {
      return html`<p class="muted">Asking Astia for the volumes…</p>`;
    }
    if (volumes === 'failed') {
      return html`<p class="muted">
        Astia couldn't be reached, and its volumes here aren't known yet.
      </p>`;
    }
    const shown = volumes.toSorted(bySeries);
    if (shown.length === 0) {
      return html`<p class="muted">Astia has no volumes of this parish.</p>`;
    }
    const groups = [...SERIES.map((s) => s.kind), null].flatMap((kind) => {
      const of = shown.filter((v) => v.kind === kind);
      return of.length === 0 ? [] : [{ kind, of }];
    });
    return html`<div class="grid">
      ${groups.map(
        (g) =>
          html`<div class="series">
            <h3>${g.kind === null ? 'Other' : seriesName(g.kind)}</h3>
            ${g.of.map((v) => this.renderVolume(v, parish.archiveId))}
          </div>`
      )}
    </div>`;
  }

  override render() {
    return html`<dialog
      aria-label=${this.heading}
      @keydown=${this.onKeyDown}
      @click=${this.onClick}
      @cancel=${(e: Event) => {
        e.preventDefault();
        this.close();
      }}
    >
      <div class="frame">
        <header>
          <div>
            <h2>${this.heading}</h2>
            <p>${this.subtitle}</p>
          </div>
          <button
            class="ghost"
            aria-label="Close"
            @click=${() => {
              this.close();
            }}
          >
            Close
          </button>
        </header>
        <div class="body">
          ${this.renderParishes()}
          <main>
            ${this.renderFits()}
            ${
              this.adding.refused === null || this.finding
                ? nothing
                : html`<p class="refused">${this.adding.refused}</p>`
            }
            <section
              class="parish"
              aria-label=${this.picker.parish.get()?.title ?? 'Parish'}
            >
              ${this.renderHead()} ${this.renderVolumes()}
            </section>
          </main>
        </div>
      </div>
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-volume-picker': VolumePickerElement;
  }
}
