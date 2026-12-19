import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { controlStyles } from '@/client/common/components/box-stage/styles';
import { missingText, unlinkedLabel } from '@/client/common/data/link-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { currentTargetOf } from '@/client/common/ui/event-target';
import type { Point } from '@/client/common/ui/pan-zoom';
import type { CitedBook, UnlinkedResolution } from '@/shared/types';

import { scanEmptyStyles } from './styles';
import { renderVolumeChange } from './volume-change';

// It names the missing record by its parish, Book and years (`cited`). The
// button or a right-click opens the Volumes of the parish in the Volume picker,
// for a search. A choice shows the Volume in place of this stage.
@customElement('sl-scan-empty')
class ScanEmptyElement extends SignalWatcher(LitElement) {
  static override styles = [controlStyles, scanEmptyStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) unlinked!: UnlinkedResolution;
  @property({ attribute: false }) cited: CitedBook | null = null;

  @state() private choosing: Point | null = null;

  override connectedCallback() {
    super.connectedCallback();
    this.addEventListener('contextmenu', this.onMenu);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('contextmenu', this.onMenu);
  }

  private at(client: Point) {
    const rect = this.getBoundingClientRect();
    return { x: client.x - rect.left, y: client.y - rect.top };
  }

  private readonly onChoose = (e: MouseEvent) => {
    const button = currentTargetOf(e, HTMLElement).getBoundingClientRect();
    this.choosing = this.at({ x: button.left, y: button.bottom + 4 });
  };

  // In place of the WebKit menu.
  private readonly onMenu = (e: MouseEvent) => {
    e.preventDefault();
    this.choosing = this.at({ x: e.clientX, y: e.clientY });
  };

  override render() {
    const { unlinked } = this.unlinked;
    return html`
      <div class="note">
        <span class="why">${unlinkedLabel(unlinked)}</span>
        <span class="hint">${missingText(unlinked, this.cited)}</span>
        <button @click=${this.onChoose}>Choose a Volume…</button>
      </div>
      ${
        this.choosing === null
          ? nothing
          : renderVolumeChange(
              this.state.viewer,
              () => {
                this.choosing = null;
              },
              this.unlinked.archive ?? null
            )
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-empty': ScanEmptyElement;
  }
}
