import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';

import { Asking } from '@/client/asking';
import { focusRingStyles } from '@/client/focus-ring';
import { markModal } from '@/client/modals';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type {
  BookKind,
  BookSuggestion,
  ChurchBookArchive,
  ChurchBookVolume,
  ListedBook,
  SuggestedVolume,
  VolumeChoice
} from '@/common/types';

import { fitLines } from './fits';
import type { FitLine } from './fits';
import {
  bySeries,
  othersOf,
  SERIES,
  seriesName,
  volumeCode,
  yearsText
} from './helpers';
import { volumePickerStyles } from './picker-styles';

import '../archive-search';

export type BookListEvent = CustomEvent<ListedBook[]>;

// A Volume to open in the Scan viewer.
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
// - An add puts a Volume on the Book list, and sends the new list
//   (`book-listed`). Any Volume can open (`open-volume`).
// - A pick of a parish scrolls its Volumes to the top.
// - Esc, the close button or a press outside send `close`.
// - From the Scan viewer (`shown`), it opens on the parish and series of the
//   shown Volume, with the Volume marked. For the reference of a source
//   (`citationId`), the Volumes that the reference fits are on top, in place of
//   the Volumes of the person.
@customElement('sl-volume-picker')
class VolumePickerElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, volumePickerStyles];

  // Its name and its purpose.
  @property() heading = 'Add volumes';
  @property() subtitle = "to this tree's list, or open one straight away";

  // The Volume of the Scan viewer, if any, with the title of its archive, and
  // the Citation of its source, if any.
  @property({ attribute: false }) shown: {
    volumeId: string | null;
    archive: string | null;
  } | null = null;
  @property({ attribute: false }) citationId: number | null = null;

  // The Volumes of the Book list, by id.
  @state() private listed = new Set<string>();

  // The Volumes that the reference of a source fits. It is null until known, or
  // without a reference.
  @state() private referenceFits: VolumeChoice[] | null = null;

  @query('dialog') private readonly dialog!: HTMLDialogElement;
  @query('section.parish') private readonly parishSection!: HTMLElement | null;

  // A parish pick from the side. Its Volumes scroll to the top after they show,
  // past the fits of the Selected person.
  private scrollToParish = false;

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private own: ChurchBookArchive[] | 'failed' | null = null;
  @state() private others: ChurchBookArchive[] = [];
  @state() private parish: ChurchBookArchive | null = null;
  @state() private volumes: ChurchBookVolume[] | 'failed' | null = null;
  @state() private finding = false;

  // The fits of the Selected person, by their id. It is null until known, and
  // after a failure.
  @state() private fits: { personId: number; lines: FitLine[] } | null = null;

  // The add of a Volume to the list, or of a parish from Astia, and the reason
  // for a refusal.
  private readonly adding = new Asking(this);

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    void this.loadParishes();
    void this.loadListed();
    if (this.citationId !== null) void this.loadReferenceFits(this.citationId);
  }

  private async loadListed() {
    const books = await this.state.api.bookList().catch(() => []);
    this.listed = new Set(books.map((b) => b.id));
  }

  private async loadReferenceFits(citationId: number) {
    const choices = await this.state.api
      .volumeChoices({ citationId })
      .catch(() => null);
    this.referenceFits = choices?.fits ?? [];
  }

  override firstUpdated() {
    this.dialog.showModal();
  }

  override updated() {
    if (!this.scrollToParish || this.volumes === null) return;
    this.scrollToParish = false;
    this.parishSection?.scrollIntoView({ block: 'start' });
  }

  override willUpdate() {
    if (this.citationId !== null) return;
    const id = this.state.selected.id.get();
    if (id !== null && this.fits?.personId !== id) void this.loadFits(id);
    if (id === null && this.fits !== null) this.fits = null;
  }

  private async loadFits(personId: number) {
    this.fits = { personId, lines: [] };
    const found: BookSuggestion[] = await this.state.api
      .personBooks({ personId })
      .catch(() => []);
    if (this.fits.personId === personId) {
      this.fits = { personId, lines: fitLines(found) };
    }
  }

  // The archives of the dataset, then the other archives of the install. The
  // first opens.
  private async loadParishes(open: ChurchBookArchive | null = null) {
    const [own, all] = await Promise.all([
      this.state.api.archives().catch(() => 'failed' as const),
      this.state.app.parishes().catch(() => [])
    ]);
    this.own = own;
    this.others = own === 'failed' ? all : othersOf(own, all);
    const parishes = [...(own === 'failed' ? [] : own), ...this.others];
    const shownIn =
      parishes.find((p) => p.title === this.shown?.archive) ?? null;
    this.pick(open ?? this.parish ?? shownIn ?? parishes[0] ?? null);
  }

  private pick(parish: ChurchBookArchive | null) {
    if (parish?.archiveId === this.parish?.archiveId && this.volumes !== null) {
      return;
    }
    this.parish = parish;
    this.volumes = null;
    if (parish !== null) void this.loadVolumes(parish);
  }

  private async loadVolumes(parish: ChurchBookArchive) {
    const volumes = await this.state.app
      .churchBooks({ archiveId: parish.archiveId })
      .catch(() => 'failed' as const);
    if (this.parish !== parish) return;
    this.volumes = volumes;
  }

  private async addFound(archive: ChurchBookArchive) {
    await this.adding.run(async () => {
      await this.state.app.addParish({ archiveId: archive.archiveId });
      this.finding = false;
      await this.loadParishes(archive);
    });
  }

  private async removeParish(parish: ChurchBookArchive) {
    await this.adding.run(async () => {
      await this.state.app.removeParish({ archiveId: parish.archiveId });
      this.parish = null;
      await this.loadParishes();
    });
  }

  private async list(volumeId: string, archiveId: string) {
    await this.adding.run(async () => {
      const books = await this.state.api.listBook({ volumeId, archiveId });
      this.listed = new Set(books.map((b) => b.id));
      this.dispatchEvent(new CustomEvent('book-listed', { detail: books }));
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
    if (this.listed.has(volumeId)) {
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

  // The Volumes that the reference of a source fits, from its years or Record
  // range.
  private renderReferenceFits() {
    const fits = this.referenceFits;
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

  // Open, or "shown" for the Volume of the Scan viewer.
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
    const { fits } = this;
    if (fits === null) return nothing;
    const name =
      this.state.selected.details.get()?.name ?? 'the Selected person';
    return html`<section class="fits" aria-label="Fits ${name}">
      <h3>Fits ${name}</h3>
      ${
        fits.lines.length === 0
          ? html`<span class="muted">Nothing their Facts date.</span>`
          : fits.lines.map(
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
      aria-current=${p.archiveId === this.parish?.archiveId ? 'true' : 'false'}
      @click=${() => {
        this.scrollToParish = true;
        this.pick(p);
        this.requestUpdate();
      }}
    >
      ${p.title}
    </button>`;
  }

  private renderParishes() {
    const own = Array.isArray(this.own) ? this.own : [];
    return html`<aside aria-label="Parishes">
      ${
        own.length === 0
          ? nothing
          : html`<h3>This tree's</h3>
              ${own.map((p) => this.renderParishButton(p))}`
      }
      ${
        this.others.length === 0
          ? nothing
          : html`<h3>Other parishes</h3>
              ${this.others.map((p) => this.renderParishButton(p))}`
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
    const { parish } = this;
    if (!this.others.some((p) => p.archiveId === parish?.archiveId)) {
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
      <span class="title">${this.parish?.title}</span>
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
          ? html`${this.renderOpen(v.id, v.label)}
            ${this.renderAdd(v.id, archiveId, v.label)}`
          : html`<span class="on">Not digitized</span>`
      }
    </div>`;
  }

  private renderVolumes() {
    const { volumes, parish } = this;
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
              aria-label=${this.parish?.title ?? 'Parish'}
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
