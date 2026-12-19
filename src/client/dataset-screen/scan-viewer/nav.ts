import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, noChange, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';

import {
  controlStyles,
  footBarStyles
} from '@/client/common/components/box-stage/styles';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { targetOf } from '@/client/common/ui/event-target';
import { keepPointer } from '@/client/common/ui/keep-pointer';

import { imageAfter, stepOf } from './keys';
import type { ImageMove } from './keys';
import { scanNavStyles } from './styles';

// The step through the Volume, floating over the foot of the scan. It shows the
// number of the shown Image, and the total after Astia gives it. The edit of a
// Box is in the pane next to the scan, not here. Pointer and wheel input stays
// here, so its use does not pan or zoom the scan under it. The button of a held
// key (←/→, with or without Shift, Home or End) shows pressed.
@customElement('sl-scan-nav')
class ScanNavElement extends SignalWatcher(LitElement) {
  static override styles = [controlStyles, footBarStyles, scanNavStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  // The move of the held key. When the key has no target, nothing shows,
  // because there is no step. At the first or last Image, its button stays
  // pressed, not disabled, until the key release.
  @state() private pressed: ImageMove | null = null;

  // During the focus, the typed text stays, also when the Images of the Volume
  // come or the shown Image changes. The blur commits it, or puts the shown
  // Image back.
  private typing = false;

  override connectedCallback() {
    super.connectedCallback();
    keepPointer(this, ['mousedown', 'wheel', 'dblclick']);
    // Capture, so it gets the key before the viewer moves.
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    window.addEventListener('blur', this.release);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    window.removeEventListener('blur', this.release);
  }

  private readonly onKey = (e: KeyboardEvent) => {
    const { viewer } = this.state;
    // It gets a key release also while a Box is pending. Else the button stays
    // pressed.
    const editing =
      e.type === 'keydown' && viewer.change.pending.get() !== null;
    const step = stepOf(e, editing)?.image;
    if (step === undefined) return;
    if (e.type === 'keyup') {
      this.pressed = null;
      return;
    }
    // A held key repeats. At the end, it has no target, but stays pressed.
    if (e.repeat && this.pressed === step) return;
    const to = imageAfter(step, viewer.image.get(), viewer.count.get());
    this.pressed = to === null ? null : step;
  };

  // A key release at another place never comes here.
  private readonly release = () => {
    this.pressed = null;
  };

  private ask(image: number) {
    this.state.viewer.show(image);
  }

  private renderMove(move: ImageMove, label: string, icon: string) {
    const to = imageAfter(
      move,
      this.state.viewer.image.get(),
      this.state.viewer.count.get()
    );
    return html`<button
      class=${this.pressed === move ? 'pressed' : ''}
      aria-label=${label}
      ?disabled=${to === null && this.pressed !== move}
      @click=${() => {
        if (to !== null) this.ask(to);
      }}
    >
      ${icon}
    </button>`;
  }

  // After Not now, the Volume is still on the old Astia filming, and read-only.
  // A click asks about the switch again.
  private renderOldFilming() {
    const { viewer } = this.state;
    if (!viewer.filming.old.get() || viewer.filming.rescan.get() !== null) {
      return nothing;
    }
    return html`<button
      class="old-filming"
      @click=${() => {
        viewer.filming.askAgain();
      }}
    >
      ⓘ Old filming
    </button>`;
  }

  override render() {
    const count = this.state.viewer.count.get();
    const image = this.state.viewer.image.get();
    return html`
      ${this.renderMove('first', 'First image', '⇤')}
      ${this.renderMove(-10, 'Back 10 images', '«')}
      ${this.renderMove(-1, 'Previous image', '‹')}
      <input
        type="number"
        min="1"
        max=${count ?? nothing}
        aria-label="Image"
        .value=${this.typing ? noChange : live(String(image))}
        @focus=${(e: FocusEvent) => {
          this.typing = true;
          targetOf(e, HTMLInputElement).select();
        }}
        @blur=${() => {
          this.typing = false;
          this.requestUpdate();
        }}
        @mousedown=${(e: MouseEvent) => {
          // A click that gives the focus selects the number for a replacement.
          // Else its press would put the caret down and drop the selection.
          const input = targetOf(e, HTMLInputElement);
          if (this.shadowRoot?.activeElement === input) return;
          e.preventDefault();
          input.focus();
        }}
        @keydown=${(e: KeyboardEvent) => {
          // Enter blurs the field, which commits the number. Escape first puts
          // back the shown Image, so the blur changes nothing. Escape stops
          // there and does not close the viewer. After both, the arrow keys
          // step again. The field marks both as handled. Else WKWebView sends
          // them to macOS, which beeps.
          const input = targetOf(e, HTMLInputElement);
          if (e.key === 'Escape') {
            e.stopPropagation();
            input.value = String(this.state.viewer.image.get());
          } else if (e.key !== 'Enter') {
            return;
          }
          e.preventDefault();
          input.blur();
        }}
        @change=${(e: Event) => {
          const input = targetOf(e, HTMLInputElement);
          this.ask(Number(input.value));
          input.value = String(this.state.viewer.image.get());
        }}
      />
      <span class="count">${count === null ? '' : `of ${count}`}</span>
      ${this.renderMove(1, 'Next image', '›')}
      ${this.renderMove(10, 'Forward 10 images', '»')}
      ${this.renderMove('last', 'Last image', '⇥')} ${this.renderOldFilming()}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-nav': ScanNavElement;
  }
}
