import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import type { TabPickEvent } from '@/client/common/components/corner-panel/panel';
import { CornerPopover } from '@/client/common/components/corner-panel/popover';
import { assistantOn } from '@/client/common/data/prefs/assistant-flag';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { goTo } from '@/client/common/state/on';
import type { ChangeOn } from '@/shared/types';

import type { ChangePickEvent } from './changes';
import { listsLabel, tabsShown } from './helpers';
import type { CornerList } from './helpers';
import { LISTS_ICON } from './icons';
import { openCount } from './reminders/helpers';
import type { VolumeOpenEvent } from './volumes';

import './assistant';
import './changes';
import '@/client/common/components/corner-panel/button';
import '@/client/common/components/corner-panel/panel';
import './photos';
import './reminders';
import './volumes';

// One button next to Settings. It opens a popover with a tab for each of the
// Reminders, the Changes, the Volumes, the Photos, and the Assistant when it is
// on. Settings opens its own popover. Only one popover is open at a time.
//
// - The popover opens on the last shown tab. A new Reminder draft, as from the
//   menu of the Scan viewer, opens it on the Reminders. Pictures that a person
//   drops on the app open it on the Photos.
// - Only the list of the open tab draws.
// - A line of a Reminder goes to its target. A pick of a Change goes to its
//   location.
// - A pick of a Volume opens it in the Scan viewer on its first Image. A pick
//   of a Photo opens it in the Photo viewer.
// - The popover stays open after all of these, so a person can continue down
//   the list.
@customElement('sl-corner')
class CornerElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      position: relative;
      display: inline-flex;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private tab: CornerList = 'volumes';

  // True when a Reminder draft was open at the last update. So a new draft
  // opens the Reminders.
  private drafted = false;

  // True when new pictures waited for their Origin at the last update. So new
  // pictures open the Photos.
  private waited = false;

  private readonly corner = new CornerPopover(this);

  override connectedCallback() {
    super.connectedCallback();
    this.state.reminders.load();
  }

  private readonly onTab = (e: TabPickEvent) => {
    const tab = tabsShown(assistantOn.get()).find((t) => t.id === e.detail);
    if (tab !== undefined) this.tab = tab.id;
  };

  private readonly onReminderGo = (e: CustomEvent<ChangeOn>) => {
    goTo(this.state, e.detail);
  };

  private readonly onChange = (e: ChangePickEvent) => {
    goTo(this.state, e.detail);
  };

  private readonly onVolume = (e: VolumeOpenEvent) => {
    const { volumeId, label } = e.detail;
    this.state.viewer.openImage({ volumeId, volume: label, image: 1 });
  };

  override willUpdate() {
    const drafting = this.state.reminders.drafting.get() !== null;
    if (drafting && !this.drafted) {
      this.corner.set(true);
      this.tab = 'reminders';
    }
    this.drafted = drafting;
    const waiting = this.state.newPhotos.waiting.get() !== null;
    if (waiting && !this.waited) {
      this.corner.set(true);
      this.tab = 'photos';
    }
    this.waited = waiting;
    if (this.tab === 'assistant' && !assistantOn.get()) this.tab = 'volumes';
  }

  private renderList() {
    switch (this.tab) {
      case 'reminders':
        return html`<sl-reminders @go=${this.onReminderGo}></sl-reminders>`;
      case 'changes':
        return html`<sl-changes @pick=${this.onChange}></sl-changes>`;
      case 'volumes':
        return html`<sl-volumes @open-volume=${this.onVolume}></sl-volumes>`;
      case 'photos':
        return html`<sl-photos></sl-photos>`;
      case 'assistant':
        return html`<sl-assistant></sl-assistant>`;
    }
  }

  override render() {
    const count = openCount(this.state.reminders.all.get()) ?? 0;
    const assistant = assistantOn.get();
    return html`
      <sl-corner-button
        label=${listsLabel(count, assistant)}
        ?expanded=${this.corner.open}
        @click=${() => {
          this.corner.set(!this.corner.open);
        }}
      >
        ${LISTS_ICON}
      </sl-corner-button>
      ${
        this.corner.open
          ? html`<sl-corner-panel
              .tabs=${tabsShown(assistant)}
              active=${this.tab}
              @tab=${this.onTab}
            >
              ${this.renderList()}
            </sl-corner-panel>`
          : nothing
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-corner': CornerElement;
  }
}
