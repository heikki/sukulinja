import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { CROSS, formatName } from '@/client/common/data/person-labels';
import {
  sectionsOpened,
  setSectionsOpened
} from '@/client/common/data/prefs/dock';
import { appState } from '@/client/common/state';
import type { AppState, Chart, LinkOpen } from '@/client/common/state';
import { householdsOf } from '@/client/common/state/people/households';
import type {
  Household,
  Relative
} from '@/client/common/state/people/households';
import { onAvatarReady } from '@/client/common/ui/avatars/cache';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { gridColumns } from '@/client/common/ui/grid-columns';
import { TimelineDrag } from '@/client/common/ui/timeline-drag';
import type { PhotoRow } from '@/shared/types';

import './facts';
import './fold';
import './header';
import './notes';
import './sources';

import { lifeText } from './life';
import { renderPhotos } from './photos';
import { personPanelStyles } from './styles';

// The open state of each section, for all people and launches, as at the last
// visit. At first, none is open.
const opened = sectionsOpened();
type Section = keyof typeof opened;

// A source pick under a Fact also opens Sources. The state stays.
function setOpened(section: Section, open: boolean) {
  opened[section] = open;
  setSectionsOpened(opened);
}

// The cross at the end is one size larger.
function crossed(life: string) {
  if (!life.endsWith(CROSS)) return life;
  return html`${life.slice(0, -CROSS.length)}<span class="cross"
      >${CROSS}</span
    >`;
}

// The row of a relative selects them. A double-click builds the chart around
// them.
function renderRelative(r: Relative, chart: Chart) {
  const life = lifeText(r.person);
  return html`<button
    class="relative"
    @click=${() => {
      chart.select(r.person.id);
    }}
    @dblclick=${() => {
      chart.makeRoot(r.person.id);
    }}
  >
    <span class="relation">${r.relation}</span>
    <span class="person">
      <span class="name">${formatName(r.person)}</span>
      ${life === '' ? nothing : html`<span class="life">${crossed(life)}</span>`}
    </span>
  </button>`;
}

// A Photo opens in the Photo viewer. The panel scrolls to the source of the
// Scan viewer.
@customElement('sl-person-panel')
class PersonPanelElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, personPanelStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ type: Boolean }) docked = false;

  private shownId: number | null = null;
  private revealed: LinkOpen | null = null;

  private avatarUnsub: (() => void) | null = null;

  // A drag of a Photo moves it on the Timeline (ADR-0047). The order holds
  // every Photo, so it waits for the Photos of the dataset.
  private readonly timeline = new TimelineDrag(
    this,
    () => {
      const all = this.state.photos.all.get();
      return Array.isArray(all) ? all : null;
    },
    (photoId, before) => {
      void this.state.photos.move(photoId, before);
    }
  );

  // A change of the width of the panel can change the number of columns of
  // the Photos.
  private readonly resize = new ResizeObserver(() => {
    this.tellColumns();
  });

  override connectedCallback() {
    super.connectedCallback();
    this.resize.observe(this);
    this.avatarUnsub = onAvatarReady(() => {
      this.requestUpdate();
    });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.avatarUnsub?.();
    this.avatarUnsub = null;
    this.resize.disconnect();
    this.state.photoViewer.setColumns('person', null);
  }

  // The Photo viewer moves one row of the Photos for ↑/↓.
  private tellColumns() {
    const count = gridColumns(this.renderRoot.querySelector('.photos'));
    this.state.photoViewer.setColumns('person', count);
  }

  private sourcesShown() {
    return opened.sources && this.docked;
  }

  // A new person starts at the top.
  override updated() {
    this.tellColumns();
    const { viewer } = this.state;
    viewer.setSourcesInView(this.sourcesShown());
    const revealing = viewer.revealing.get();
    if (revealing !== this.revealed) {
      this.revealed = revealing;
      if (revealing !== null) void this.revealSource(revealing.citation.id);
    }
    const id = this.state.selected.details.get()?.id ?? null;
    if (id === this.shownId) return;
    this.shownId = id;
    this.scrollTop = 0;
  }

  private sourcesSection() {
    return this.renderRoot.querySelector('[data-section="sources"]');
  }

  private async openSources() {
    if (!opened.sources) {
      setOpened('sources', true);
      this.requestUpdate();
      await this.updateComplete;
      await this.sourcesSection()?.querySelector('sl-fold')?.settled();
    }
    return this.sourcesSection()?.querySelector('sl-person-sources') ?? null;
  }

  // The viewer does not open Sources.
  private async revealSource(id: number) {
    if (!opened.sources) return;
    await this.sourcesSection()?.querySelector('sl-person-sources')?.reveal(id);
  }

  private async showSource(citationId: number) {
    await (await this.openSources())?.show(citationId);
  }

  private renderFamily(households: Household[]) {
    return households.map(
      (h) => html`
        <div class="family">
          ${h.map((r) => renderRelative(r, this.state.chart))}
        </div>
      `
    );
  }

  // A click on the shown Photo makes these Photos the list of the steps. They
  // are in the order of the Timeline.
  private renderPhotos(personId: number, photos: PhotoRow[]) {
    const { photoViewer, chart, api } = this.state;
    const shown = photoViewer.opened.get()?.id ?? null;
    if (photos.length > 1) this.state.photos.load();
    return renderPhotos(
      photos,
      { personId, shown },
      {
        thumb: api.photoThumbUrl,
        media: api.mediaUrl,
        open: (p) => {
          chart.openPhoto(p);
        },
        drag: this.timeline
      }
    );
  }

  private renderSection(
    section: Section,
    label: string,
    content: () => unknown
  ) {
    const open = opened[section];
    return html`
      <section data-section=${section}>
        <h3>
          <button
            class="toggle"
            aria-expanded=${open ? 'true' : 'false'}
            @click=${() => {
              setOpened(section, !open);
              this.requestUpdate();
            }}
          >
            ${label}
          </button>
        </h3>
        <sl-fold .open=${open}>
          <div class="section-body">${content()}</div>
        </sl-fold>
      </section>
    `;
  }

  override render() {
    const { selected } = this.state;
    const error = selected.error.get();
    if (error !== null) {
      return html`<div class="body muted">Couldn't load: ${error}</div>`;
    }
    const d = selected.details.get();
    if (d === null) return html`<div class="body muted">Loading…</div>`;
    const stale = d.id !== selected.id.get();
    const households = householdsOf(d.id, this.state.tree.people.get());
    return html`
      <div class="body ${stale ? 'stale' : ''}">
        ${
          households.length === 0
            ? nothing
            : this.renderSection('family', 'Family', () =>
                this.renderFamily(households)
              )
        }
        ${this.renderSection(
          'facts',
          'Facts',
          () =>
            html`<sl-person-facts
              .facts=${d.facts}
              .marriages=${d.marriages}
              .notes=${d.notes}
              @show-source=${(e: CustomEvent<number>) => {
                void this.showSource(e.detail);
              }}
            ></sl-person-facts>`
        )}
        ${this.renderSection(
          'notes',
          'Notes',
          () =>
            html`<sl-notes
              adding
              .notes=${d.notes.filter((n) => n.factId === null)}
            ></sl-notes>`
        )}
        ${
          d.citations.length === 0
            ? nothing
            : this.renderSection(
                'sources',
                'Sources',
                () =>
                  html`<sl-person-sources
                    ?shown=${this.sourcesShown()}
                  ></sl-person-sources>`
              )
        }
        ${
          d.photos.length === 0
            ? nothing
            : this.renderSection('photos', 'Photos', () =>
                this.renderPhotos(d.id, d.photos)
              )
        }
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-panel': PersonPanelElement;
  }
}
