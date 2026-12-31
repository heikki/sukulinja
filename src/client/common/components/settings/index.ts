import { consume } from '@lit/context';
import { css, html, LitElement, nothing, svg } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { Ask } from '@/client/common/components/ask';
import {
  CornerPopover,
  popoverStyles
} from '@/client/common/components/corner-panel/popover';
import { ApiError } from '@/client/common/data/dataset-api';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import {
  currentAppearance,
  setAppearance
} from '@/client/common/data/prefs/appearance';
import type { Appearance } from '@/client/common/data/prefs/appearance';
import {
  assistantOn,
  setAssistantOn
} from '@/client/common/data/prefs/assistant-flag';
import { cousinsOn, setCousinsOn } from '@/client/common/data/prefs/cousins';
import {
  ALL_GENERATIONS,
  GENERATION_CHOICES,
  preferredGenerations,
  setPreferredGenerations
} from '@/client/common/data/prefs/generations';
import {
  pageNumbersOn,
  setPageNumbersOn
} from '@/client/common/data/prefs/page-numbers-flag';
import { appApi } from '@/client/common/state';
import { formatBytes } from '@/client/common/ui/bytes';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { LinkBrowser, StorageStatus } from '@/shared/types';

import '@/client/common/components/ask';
import './assistant-choices';
import './assistant-key';
import './offload-folder';
import './sshy-login';

import { capDrop, clearDrop } from './helpers';
import type { StorageDrop } from './helpers';
import { knownOf } from './known';
import { OFF_ON, rowStyles, segmented } from './segmented';

export type GenerationsChangeEvent = CustomEvent<number>;

const APPEARANCES: ReadonlyArray<{ value: Appearance; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
];

const BROWSERS: ReadonlyArray<{ value: LinkBrowser; label: string }> = [
  { value: 'default', label: 'Default browser' },
  { value: 'safari', label: 'Safari' }
];

const GEAR_ICON = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  ${svg`
    <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5" />
    <circle cx="8" cy="8" r="1.75" fill="none" stroke="currentColor" stroke-width="1.4" />
    <path
      d="M 12.5 8 H 14.75 M 11.18 11.18 L 12.77 12.77 M 8 12.5 V 14.75 M 4.82 11.18 L 3.23 12.77 M 3.5 8 H 1.25 M 4.82 4.82 L 3.23 3.23 M 8 3.5 V 1.25 M 11.18 4.82 L 12.77 3.23"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
    />
  `}
</svg>`;

// The gear in the top-right corner of the window, and its popover. Inside a
// dataset, the gear is next to the person search.
//
// - Inside a dataset, the popover first names the dataset (`datasetName`) and
//   links back to the chooser.
// - It is not modal, so the chart stays visible and reflows when Generations
//   changes. A click outside, the gear, or Escape closes it.
// - Generations is the Generation limit of the chart. Its last choice, "5+",
//   shows every generation. Inside a dataset, the
//   chart owns the value (`generations`) and gets picks through
//   `generations-change`. The landing page has no chart, so the row shows the
//   preferred value. Every pick also becomes the preference for the open of a
//   dataset.
// - Cousins shows the marriages and the kids of the Aunts/Uncles in the chart.
// - Open links in chooses the browser of the links to the web. The app keeps
//   it, and the row asks for it at each open, as Scans on disk does.
// - SSHY takes the login of a member, for the church books that only SSHY has.
// - Scans on disk belongs to the install, and the app keeps it. The row asks
//   for it at each open of the popover. Until the answer comes, it shows the
//   last value (known.ts).
// - An action that would remove downloaded scans, Remove all or a cap below the
//   used space, asks for a confirm in a dialog first. The dialog names the size
//   that goes.
@customElement('sl-settings')
class SettingsElement extends LitElement {
  static override styles = [
    focusRingStyles,
    popoverStyles,
    rowStyles,
    css`
      :host {
        position: relative;
        display: inline-flex;
      }
      button.gear {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 2rem;
        height: 2rem;
        padding: 0;
        background: var(--card);
        color: var(--muted);
        border: 1px solid var(--border);
        border-radius: 6px;
        cursor: pointer;
      }
      button.gear:hover,
      button.gear[aria-expanded='true'] {
        color: var(--accent);
        border-color: var(--accent);
      }
      button.gear svg {
        width: 1rem;
        height: 1rem;
      }
      /* The size of its content. Else shrink-to-fit would use the size of
       its positioned host, which is as small as the gear. */
      .popover {
        width: max-content;
        display: grid;
        grid-template-columns: auto auto;
        align-items: center;
        gap: 0.75rem 1.25rem;
        white-space: nowrap;
      }
      /* Lines across both columns, around the rows of the Assistant. */
      .rule {
        grid-column: 1 / -1;
        align-self: stretch;
        height: 0;
        margin: 0.25rem 0;
        border: 0;
        border-top: 1px solid var(--border);
      }
      /* Next to a row of lines, at the level of its first line. */
      .label.top {
        align-self: start;
      }
      .dataset {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 1.25rem;
        font-size: 0.85rem;
      }
      .dataset .name {
        font-weight: 600;
      }
      .dataset a {
        color: var(--accent);
        text-decoration: none;
      }
      .dataset a:hover {
        text-decoration: underline;
      }
      .usage {
        grid-column: 2;
        display: grid;
        gap: 0.5rem;
        margin-top: -0.1rem;
        font-size: 0.8rem;
        color: var(--muted);
      }
      .meter {
        height: 4px;
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 3px;
        overflow: hidden;
      }
      .meter div {
        height: 100%;
        background: var(--accent);
      }
      .caption {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
      }
      .caption button {
        padding: 0;
        background: none;
        color: var(--accent);
        border: 0;
        font: inherit;
        cursor: pointer;
      }
      .caption button:hover:not(:disabled) {
        text-decoration: underline;
      }
      .caption button:disabled {
        color: var(--muted);
        opacity: 0.6;
        cursor: default;
      }
    `
  ];

  @consume({ context: appApi }) private readonly app!: AppApi;

  @property({ attribute: false }) generations: number | null = null;
  @property({ attribute: false }) datasetName: string | null = null;

  @state() private appearance: Appearance = currentAppearance();
  @state() private preferred = preferredGenerations();
  // It is null until the app answers, and a string after a failure.
  @state() private storage: StorageStatus | string | null = null;
  // It is null until the app answers.
  @state() private browser: LinkBrowser | null = null;
  @state() private confirming: StorageDrop | null = null;
  @state() private dropping = false;

  // Esc closes the confirm dialog first.
  private readonly corner = new CornerPopover(this, () => {
    if (this.confirming === null) this.corner.set(false);
    else this.cancelDrop();
  });

  private get open() {
    return this.corner.open;
  }

  private pickGenerations(n: number) {
    setPreferredGenerations(n);
    this.preferred = n;
    if (this.generations === null || n === this.generations) return;
    this.dispatchEvent(
      new CustomEvent('generations-change', { detail: n, bubbles: true })
    );
  }

  // Every request answers with the current Storage. A refusal shows in its
  // place.
  private async askStorage(asked: () => Promise<StorageStatus>) {
    try {
      const storage = await asked();
      this.storage = storage;
      knownOf(this.app).storage = storage;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.storage = err.message;
    }
  }

  // A refusal keeps the last value.
  private async askBrowser(asked: () => Promise<LinkBrowser>) {
    try {
      const browser = await asked();
      this.browser = browser;
      knownOf(this.app).browser = browser;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
    }
  }

  private async setCap(cap: number) {
    await this.askStorage(async () => await this.app.setStorageCap({ cap }));
  }

  // A cap that keeps everything on disk saves immediately. A cap that would
  // remove scans asks first.
  private pickCap(cache: StorageStatus, cap: number) {
    const drop = capDrop(cache.used, cap);
    if (drop === null) void this.setCap(cap);
    else this.confirming = drop;
  }

  private cancelDrop() {
    if (!this.dropping) this.confirming = null;
  }

  private async confirmDrop(drop: StorageDrop) {
    this.dropping = true;
    try {
      if (drop.kind === 'clear') {
        await this.askStorage(this.app.clearStorage);
      } else await this.setCap(drop.cap);
    } finally {
      this.dropping = false;
      this.confirming = null;
    }
  }

  private pickAppearance(appearance: Appearance) {
    setAppearance(appearance);
    this.appearance = appearance;
  }

  override render() {
    return html`
      <button
        class="gear"
        aria-label="Settings"
        aria-haspopup="true"
        aria-expanded=${this.open}
        @click=${() => {
          this.corner.set(!this.open);
          if (!this.open) return;
          this.storage ??= knownOf(this.app).storage ?? null;
          void this.askStorage(this.app.storage);
          this.browser ??= knownOf(this.app).browser ?? null;
          void this.askBrowser(this.app.linkBrowser);
        }}
      >
        ${GEAR_ICON}
      </button>
      ${this.open ? this.renderPopover() : nothing}
      ${
        this.confirming === null
          ? nothing
          : this.renderDropDialog(this.confirming)
      }
    `;
  }

  private renderDropDialog(drop: StorageDrop) {
    const clear = drop.kind === 'clear';
    const ask: Ask = clear
      ? {
          title: 'Remove all downloaded scans?',
          text: html`All <strong>${formatBytes(drop.bytes)}</strong> of
            downloaded scans will be
            removed.${drop.kept > 0 ? ' The cited images of offloaded volumes stay.' : ''}`,
          step: 'Remove all',
          tone: 'danger'
        }
      : {
          title: `Lower the cap to ${formatBytes(drop.cap)}?`,
          text: html`About <strong>${formatBytes(drop.bytes)}</strong> of
            downloaded scans, the least recently viewed, will be removed to fit.`,
          step: 'Lower cap',
          tone: 'danger'
        };
    return html`<sl-ask
      .ask=${ask}
      .busy=${this.dropping ? 'Removing…' : null}
      @cancel=${() => {
        this.cancelDrop();
      }}
      @confirm=${() => {
        void this.confirmDrop(drop);
      }}
    ></sl-ask>`;
  }

  private renderPopover() {
    return html`
      <div class="popover" role="group" aria-label="Settings">
        ${this.renderDataset()} ${this.renderAppearance()}
        ${this.renderGenerations()} ${this.renderCousins()}
        ${this.renderBrowser()}
        <hr class="rule" />
        ${this.renderStorage()}
        <span class="label top">Offload folder</span>
        <sl-offload-folder></sl-offload-folder>
        <hr class="rule" />
        <span class="label top">SSHY</span>
        <sl-sshy-login></sl-sshy-login>
        <hr class="rule" />
        ${this.renderPageNumbers()} ${this.renderAssistant()}
      </div>
    `;
  }

  // When on, its key, model and answer style are below. Lines above and below
  // separate it.
  private renderAssistant() {
    const on = assistantOn.get();
    return html`
      <hr class="rule" />
      <span class="label">Assistant</span>
      ${segmented('Assistant', OFF_ON, on, (value) => {
        setAssistantOn(value);
        this.requestUpdate();
      })}
      ${
        on
          ? html`<span></span><sl-assistant-key></sl-assistant-key>
              <sl-assistant-choices></sl-assistant-choices>`
          : nothing
      }
      <hr class="rule" />
    `;
  }

  private renderBrowser() {
    if (this.browser === null) return nothing;
    return html`
      <span class="label">Open links in</span>
      ${segmented('Open links in', BROWSERS, this.browser, (browser) => {
        void this.askBrowser(
          async () => await this.app.setLinkBrowser({ browser })
        );
      })}
    `;
  }

  private renderPageNumbers() {
    return html`
      <span class="label">Page numbers</span>
      ${segmented('Page numbers', OFF_ON, pageNumbersOn.get(), (value) => {
        setPageNumbersOn(value);
        this.requestUpdate();
      })}
    `;
  }

  private renderDataset() {
    if (this.datasetName === null) return nothing;
    return html`
      <span class="label">Dataset</span>
      <div class="dataset">
        <span class="name">${this.datasetName}</span>
        <a href="/">All datasets</a>
      </div>
    `;
  }

  private renderAppearance() {
    return html`
      <span class="label">Appearance</span>
      ${segmented('Appearance', APPEARANCES, this.appearance, (value) => {
        this.pickAppearance(value);
      })}
    `;
  }

  private renderStorage() {
    const cache = this.storage;
    if (cache === null || typeof cache === 'string') {
      return html`
        <span class="label">Scans on disk</span>
        <span class="label">${cache ?? 'Asking the app…'}</span>
      `;
    }
    return html`
      <span class="label">Scans on disk</span>
      <div
        class="segmented"
        title="Kept under this; the least recently viewed go first"
      >
        ${cache.caps.map(
          (cap) => html`
            <button
              aria-pressed=${cap === cache.cap}
              @click=${() => {
                this.pickCap(cache, cap);
              }}
            >
              ${formatBytes(cap)}
            </button>
          `
        )}
      </div>
      <div class="usage">
        <div class="meter" aria-hidden="true">
          <div
            style="width: ${Math.min(100, (100 * cache.used) / cache.cap)}%"
          ></div>
        </div>
        <div class="caption">
          <span
            >${formatBytes(cache.used)} of ${formatBytes(cache.cap)} used</span
          >
          <button
            ?disabled=${clearDrop(cache) === null}
            @click=${() => {
              this.confirming = clearDrop(cache);
            }}
          >
            Remove all…
          </button>
        </div>
      </div>
    `;
  }

  private renderCousins() {
    return html`
      <span class="label">Cousins</span>
      ${segmented('Cousins', OFF_ON, cousinsOn.get(), (value) => {
        setCousinsOn(value);
        this.requestUpdate();
      })}
    `;
  }

  private renderGenerations() {
    const current = this.generations ?? this.preferred;
    return html`
      <span class="label">Generations</span>
      <div class="segmented">
        ${GENERATION_CHOICES.map(
          (n) => html`
            <button
              aria-pressed=${n === current}
              aria-label=${n === ALL_GENERATIONS ? 'All' : String(n)}
              @click=${() => {
                this.pickGenerations(n);
              }}
            >
              ${n === ALL_GENERATIONS ? '5+' : n}
            </button>
          `
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-settings': SettingsElement;
  }
}
