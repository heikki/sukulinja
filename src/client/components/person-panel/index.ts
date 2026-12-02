import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { focusRingStyles } from '@/client/focus-ring';
import { appState } from '@/client/state';
import type { AppState, Chart, LinkOpen } from '@/client/state';
import type { PhotoRow } from '@/common/types';

import { onAvatarReady } from '../tree-view/avatar-cache';
import { CROSS, formatName } from '../tree-view/renderer';

import './facts';
import './fold';
import './header';
import './sources';

import { householdsOf, lifeText } from './family';
import type { Household, Relative } from './family';
import { sectionsOpened, setSectionsOpened } from './helpers';
import { renderPhotos } from './photos';
import { personPanelStyles } from './styles';

// The open state of each section, for all people and launches, as at the last
// visit. At first, none is open.
const opened = sectionsOpened();
type Section = keyof typeof opened;

// Its heading opens or closes it. A source pick under a Fact also opens
// Sources. The state stays.
function setOpened(section: Section, open: boolean) {
  opened[section] = open;
  setSectionsOpened(opened);
}

// Dates in the format of the list. The cross at the end is one size larger.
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

// The family, Facts, sources and Photos of the Selected person, next to the
// chart. A Photo opens in the Photo viewer. The panel scrolls to the source of
// the Scan viewer.
@customElement('sl-person-panel')
class PersonPanelElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, personPanelStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  // True when the dock of the panel is open.
  @property({ type: Boolean }) docked = false;

  // The person of the shown details.
  private shownId: number | null = null;
  // The open of the Scan viewer that the panel last scrolled to, as `revealing`
  // gives it.
  private revealed: LinkOpen | null = null;

  // Draws again after the crop of the faces of the Photos.
  private avatarUnsub: (() => void) | null = null;

  override connectedCallback() {
    super.connectedCallback();
    this.avatarUnsub = onAvatarReady(() => {
      this.requestUpdate();
    });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.avatarUnsub?.();
    this.avatarUnsub = null;
  }

  // True when the sources are visible: their section is open, and the dock of
  // the panel is open.
  private sourcesShown() {
    return opened.sources && this.docked;
  }

  // A new person starts at the top.
  override updated() {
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

  // Opens Sources if necessary, and resolves after the slide.
  private async openSources() {
    if (!opened.sources) {
      setOpened('sources', true);
      this.requestUpdate();
      await this.updateComplete;
      await this.sourcesSection()?.querySelector('sl-fold')?.settled();
    }
    return this.sourcesSection()?.querySelector('sl-person-sources') ?? null;
  }

  // Scrolls to the source of the Scan viewer when Sources is open. The viewer
  // does not open Sources.
  private async revealSource(id: number) {
    if (!opened.sources) return;
    await this.sourcesSection()?.querySelector('sl-person-sources')?.reveal(id);
  }

  // Unfolds and scrolls to a source that a person picked under a Fact.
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

  // A click while the Photo viewer shows it does nothing.
  private renderPhotos(personId: number, photos: PhotoRow[]) {
    const { photoViewer, chart, api } = this.state;
    const shown = photoViewer.opened.get()?.id ?? null;
    return renderPhotos(
      photos,
      { personId, shown },
      {
        thumb: api.photoThumbUrl,
        media: api.mediaUrl,
        open: (p) => {
          if (p.id !== shown) chart.openPhoto(p);
        }
      }
    );
  }

  // A heading that shows or hides the content after it.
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
    const households = householdsOf(d.id, this.state.chart.people.get());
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
              @show-source=${(e: CustomEvent<number>) => {
                void this.showSource(e.detail);
              }}
            ></sl-person-facts>`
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
