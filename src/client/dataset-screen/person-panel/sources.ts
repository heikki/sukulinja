import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type {
  AppState,
  LinkOpen,
  LinkStatus,
  Source,
  SourceGroup
} from '@/client/common/state';
import { editsInViewer } from '@/client/common/state/viewer/source-edit';
import { currentTargetOf, targetOf } from '@/client/common/ui/event-target';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formStyles } from '@/client/common/ui/form-styles';
import type {
  ChurchBookArchive,
  CitationRow,
  Link,
  RecordView
} from '@/shared/types';

import '@/client/common/components/archive-search';
import './fold';
import './source-text';
import './source-text-form';

import { findsArchive, headingOf, titleText } from './helpers';
import { isMenuKey, RowMenu } from './row-menu';
import { personSourcesStyles } from './sources-styles';
import { definitionListStyles } from './styles';

function renderRecord(r: RecordView) {
  return html`
    <div class="who">${r.name}</div>
    <dl>
      ${r.fields.map(
        (f) =>
          html`<dt>${f.label}</dt>
            <dd>${f.value}</dd>`
      )}
    </dl>
    ${
      r.household.length === 0
        ? nothing
        : html`
            <div class="household">Household · ${r.household.length}</div>
            <table>
              ${r.household.map(
                (m) => html`
                  <tr>
                    <td>${m.relation ?? ''}</td>
                    <td>${m.name}</td>
                    <td>${m.born ?? ''}</td>
                  </tr>
                `
              )}
            </table>
          `
    }
  `;
}

function renderFold(open: boolean, fold: () => void) {
  const label = open ? 'Hide the record' : 'Show the record';
  return html`<button
    class="fold"
    aria-expanded=${open ? 'true' : 'false'}
    aria-label=${label}
    @click=${fold}
  ></button>`;
}

// The chip has the Certainty of its Link, for the tint of the styles.
function renderStatus(status: LinkStatus | null, entry: string | null) {
  if (status === null) return nothing;
  return html`<div class="status">
    ${entry === null ? nothing : html`<span class="entry">${entry}</span>`}
    ${
      status.label === null
        ? nothing
        : html`<span
            class="chip"
            data-certainty=${status.link?.certainty ?? nothing}
            >${status.label}</span
          >`
    }
  </div>`;
}

function renderDetails(body: unknown) {
  return html` <div class="record">${body}</div> `;
}

// It links a Volume there, or a search through the books of the archive was
// done for it.
function isFiled(status: LinkStatus | null) {
  return status !== null && (status.link !== null || status.browse !== null);
}

function filedEntry(c: CitationRow, filed: boolean) {
  return filed ? c.referenceEntry : null;
}

// True when the Link of a source is to an Image of its Volume, so the viewer
// shows that Image.
function hasImage(source: { link: Link | null }) {
  return source.link !== null && source.link.precision !== 'volume';
}

// The states of a source. `active`: a click opens it. `viewing`: the Scan
// viewer shows it on its Image. `elsewhere`: the viewer is open on it at
// another place. `linked`: it is under its archive, with its Volume or Book as
// title.
function sourceClass(flags: Record<string, boolean>) {
  const on = Object.entries(flags).filter(([, v]) => v);
  return ['source', ...on.map(([k]) => k)].join(' ');
}

// The record of the source, and the search for its archive below it. It shows a
// record as read, or else its text.
function renderBody(c: CitationRow, heading: string, archive: unknown) {
  if (c.record !== null) return html`${renderRecord(c.record)} ${archive}`;
  return html`<sl-source-text .citation=${c} .heading=${heading}
    >${archive}</sl-source-text
  >`;
}

// The sources of the Selected person, in their groups. A church-book source
// opens its scan in the Scan viewer, which marks the shown source. Another
// source unfolds its record. Record links open outside the app, because the
// desktop shell gives target=_blank to the browser.
//
// A right-click, Shift+F10 or the menu key shows _Edit_ and _Delete_, as Facts
// does. _Edit_ of an Entry with a Box opens its Entry pane in the Scan viewer,
// as _Edit_ on its Box does. _Edit_ of another source without a record edits
// its text in a modal. A record has no edit. _Delete_ asks first.
@customElement('sl-person-sources')
class PersonSourcesElement extends SignalWatcher(LitElement) {
  static override styles = [
    focusRingStyles,
    definitionListStyles,
    formStyles,
    personSourcesStyles
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ type: Boolean }) shown = false;

  // The others show only their heading and links.
  @state() private unfolded: number | null = null;

  @state() private finding: number | null = null;
  private readonly linking = new Asking(this);

  private readonly menu = new RowMenu<Source>(this);
  // The source with its text in an edit.
  @state() private retexting: CitationRow | null = null;

  private shownId: number | null = null;
  private lastOpen: { source: LinkOpen | null; personId: number | null } = {
    source: null,
    personId: null
  };

  // The source of the Scan viewer, unless the viewer moved away from its Link.
  private get viewing() {
    const { viewer } = this.state;
    return viewer.away.get() ? null : viewer.source.get();
  }

  // A new person starts with every source folded. It waits for their details,
  // not for the selection. So the old view does not jump before its
  // replacement.
  override willUpdate() {
    const id = this.state.selected.details.get()?.id ?? null;
    if (id === this.shownId) return;
    this.shownId = id;
    this.unfolded = null;
    this.menu.close();
    this.retexting = null;
  }

  override updated() {
    this.focusOnClose();
  }

  async reveal(citationId: number) {
    await this.updateComplete;
    this.renderRoot
      .querySelector(`[data-citation="${citationId}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  async show(citationId: number) {
    this.unfolded = citationId;
    await this.reveal(citationId);
  }

  // When the Scan viewer closes, the focus goes back to its source, if visible.
  // When the close comes from the selection of another person, the focus stays
  // at the place of that selection.
  private focusOnClose() {
    const source = this.state.viewer.source.get();
    const personId = this.state.selected.id.get();
    const last = this.lastOpen;
    this.lastOpen = { source, personId };
    if (last.source === null || source !== null) return;
    if (personId !== last.personId || !this.shown) return;
    const title = this.renderRoot.querySelector(
      `[data-citation="${last.source.citation.id}"] button.title`
    );
    if (title instanceof HTMLElement) title.focus({ preventScroll: true });
  }

  private showing(c: CitationRow) {
    const { viewer } = this.state;
    return viewer.source.get()?.citation.id === c.id && !viewer.away.get();
  }

  // The action of a click on the source. A church book with a scan opens its
  // scan. Else the viewer opens a search through the Volumes of its parish, if
  // possible. Else the click unfolds its record. A click while the viewer shows
  // its Link does nothing. Away from the Link, the click goes back. Only the
  // chevron folds a record.
  private actionOf(c: CitationRow, status: LinkStatus | null) {
    const { viewer } = this.state;
    return () => {
      if (this.showing(c)) return;
      if (!viewer.openSource({ citation: c, status }, { reveal: true })) {
        this.unfolded = c.id;
      }
    };
  }

  private fold(id: number) {
    this.unfolded = this.unfolded === id ? null : id;
  }

  private find(id: number | null) {
    this.finding = id;
    this.linking.forget();
  }

  // From now on, every source with the parish spelling links into the archive.
  // The Links of the person resolve again.
  private async link(spelling: string, archive: ChurchBookArchive) {
    await this.linking.run(async () => {
      await this.state.app.linkSpelling({
        spelling,
        archiveId: archive.archiveId
      });
      this.finding = null;
    });
  }

  // An Entry opens in the Scan viewer. Else its text goes into an edit.
  private edit(source: Source) {
    if (!this.state.viewer.editSource(source)) {
      this.retexting = source.citation;
    }
  }

  private menuItems(source: Source) {
    const editable = editsInViewer(source) || source.citation.record === null;
    const items = [{ label: 'Delete', run: this.menu.askDelete }];
    if (!editable) return items;
    return [
      {
        label: 'Edit',
        run: () => {
          this.edit(source);
        }
      },
      ...items
    ];
  }

  private renderRetext() {
    const { retexting } = this;
    if (retexting === null) return nothing;
    return html`<sl-source-text-form
      .citation=${retexting}
      @closed=${() => {
        this.retexting = null;
      }}
    ></sl-source-text-form>`;
  }

  // A delete of a Citation goes through the Scan viewer (ADR-0021).
  private renderMenu() {
    return this.menu.render({
      items: (source) => this.menuItems(source),
      ask: () => ({ title: 'Delete citation?' }),
      remove: async (source) => {
        await this.state.viewer.uncite(source.citation.id);
      }
    });
  }

  // The Astia search for the archive of the parish of the reference, when none
  // is known. The result applies to every source with the same spelling. A
  // wrong Volume changes in the Scan viewer instead, for only this source.
  private renderArchive(c: CitationRow, status: LinkStatus | null) {
    const spelling = c.cited?.parish ?? null;
    if (!findsArchive(c, status) || spelling === null) return nothing;
    if (this.finding !== c.id) {
      // The click does not go to the source. At that time, the search replaced
      // the button and is no longer in the source.
      return html`<button
        class="archive"
        @click=${(e: Event) => {
          e.stopPropagation();
          this.find(c.id);
        }}
      >
        Find archive in Astia
      </button>`;
    }
    // A click in the search does not go to the source. Else Cancel would fold
    // it.
    return html`<div
      class="finding"
      @click=${(e: Event) => {
        e.stopPropagation();
      }}
    >
      <p class="hint">
        Sources giving the parish as “${spelling}” will all link into the
        archive chosen.
      </p>
      <sl-archive-search
        .name=${spelling}
        label="Parish's archive in Astia"
        ?busy=${this.linking.busy}
        .error=${this.linking.refused}
        @archive-chosen=${(e: CustomEvent<ChurchBookArchive>) => {
          void this.link(spelling, e.detail);
        }}
        @cancel=${() => {
          this.find(null);
        }}
      ></sl-archive-search>
    </div>`;
  }

  private markOf(c: CitationRow) {
    const { viewer } = this.state;
    const { viewing: on } = this;
    const shown = on?.citation.id === c.id && hasImage(on);
    const open = !shown && viewer.source.get()?.citation.id === c.id;
    const viewing = shown || (open && viewer.placing.get());
    return { viewing, elsewhere: open && !viewing };
  }

  // A click on a church-book source opens its scan. A click on another source
  // unfolds its details. For both, the chevron shows or hides the details: the
  // record, the links and the actions. The details show only when selected. An
  // open in the Scan viewer does not change them. A source that supports no
  // Fact is dim, as Facts dims a Fact with no source.

  private renderCitation(source: Source) {
    const { citation: c, status } = source;
    const { viewing, elsewhere } = this.markOf(c);
    const heading = headingOf(c);
    const filed = isFiled(status);
    const open = this.unfolded === c.id;
    const act = this.actionOf(c, status);
    return html`
      <article
        class=${sourceClass({
          active: true,
          viewing,
          elsewhere,
          linked: filed,
          unsupporting: c.supports.length === 0,
          menued: this.menu.row?.citation.id === c.id
        })}
        data-citation=${c.id}
        @click=${(e: Event) => {
          const on = targetOf(e, Element);
          if (on.closest('a, .fold, .record') === null) act();
        }}
        @contextmenu=${(e: MouseEvent) => {
          e.preventDefault();
          this.menu.open(source, { x: e.clientX, y: e.clientY });
        }}
        @keydown=${(e: KeyboardEvent) => {
          // From the keyboard, the menu opens under the start of the title.
          if (!isMenuKey(e)) return;
          e.preventDefault();
          const row = currentTargetOf(e, Element);
          const title = row.querySelector('button.title') ?? row;
          const at = title.getBoundingClientRect();
          this.menu.open(source, { x: at.left + 16, y: at.bottom });
        }}
      >
        <div class="top">
          <div class="lines">
            <button class="title" aria-current=${viewing ? 'true' : nothing}>
              ${titleText(c, status)}
            </button>
            ${renderStatus(status, filedEntry(c, filed))}
          </div>
          ${renderFold(open, () => {
            this.fold(c.id);
          })}
        </div>
        <sl-fold .open=${open}>
          ${renderDetails(
            renderBody(c, heading, this.renderArchive(c, status))
          )}
        </sl-fold>
      </article>
    `;
  }

  // Each source keeps its own element. So the sources of another person or a
  // new order never slide an open source shut.
  private renderGroup(g: SourceGroup) {
    return html`
      ${g.label === null ? nothing : html`<h4>${g.label}</h4>`}
      ${repeat(
        g.sources,
        (source) => source.citation.id,
        (source) => this.renderCitation(source)
      )}
    `;
  }

  override render() {
    const groups = this.state.selected.sources.get();
    return html`${groups.map((g) => this.renderGroup(g))} ${this.renderMenu()}
    ${this.renderRetext()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-sources': PersonSourcesElement;
  }
}
