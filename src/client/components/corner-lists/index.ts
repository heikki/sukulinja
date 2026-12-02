import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { assistantOn } from '@/client/assistant-flag';
import { goTo } from '@/client/on';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type { On } from '@/common/types';

import type { ChangePickEvent } from '../changes-list';
import type { TabPickEvent } from '../corner-panel/panel';
import { CornerPopover } from '../corner-panel/popover';
import { openCount } from '../reminders-list/helpers';
import type { VolumeOpenEvent } from '../volumes';
import { listsLabel, tabsShown } from './helpers';
import type { CornerList } from './helpers';
import { LISTS_ICON } from './icons';

import '../assistant-panel';
import '../changes-list';
import '../corner-panel/button';
import '../corner-panel/panel';
import '../photos-list';
import '../reminders-list';
import '../volumes';

// One button next to Settings. It opens a popover with a tab for each of the
// Reminders, the Changes, the Volumes, the Photos, and the Assistant when it is
// on. Settings opens its own popover. Only one popover is open at a time.
//
// - The popover opens on the last shown tab. A new Reminder draft, as from the
//   menu of the Scan viewer, opens it on the Reminders.
// - Only the list of the open tab draws.
// - A line of a Reminder goes to its target. A pick of a Change goes to its
//   location.
// - A pick of a Volume opens it in the Scan viewer on its first Image. A pick
//   of a Photo opens it in the Photo viewer.
// - The popover stays open after all of these, so a person can continue down
//   the list.
@customElement('sl-corner-lists')
class CornerListsElement extends SignalWatcher(LitElement) {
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

  // Gets a call when the popover closes: by the open of another popover, a
  // press outside, or Esc.
  private readonly corner = new CornerPopover(this);

  override connectedCallback() {
    super.connectedCallback();
    this.state.reminders.load();
  }

  private readonly onTab = (e: TabPickEvent) => {
    const tab = tabsShown(assistantOn.get()).find((t) => t.id === e.detail);
    if (tab !== undefined) this.tab = tab.id;
  };

  private readonly onReminderGo = (e: CustomEvent<On>) => {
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
    if (this.tab === 'assistant' && !assistantOn.get()) this.tab = 'volumes';
  }

  private renderList() {
    switch (this.tab) {
      case 'reminders':
        return html`<sl-reminders-list
          @go=${this.onReminderGo}
        ></sl-reminders-list>`;
      case 'changes':
        return html`<sl-changes-list @pick=${this.onChange}></sl-changes-list>`;
      case 'volumes':
        return html`<sl-volumes-list
          @open-volume=${this.onVolume}
        ></sl-volumes-list>`;
      case 'photos':
        return html`<sl-photos-list></sl-photos-list>`;
      case 'assistant':
        return html`<sl-assistant-panel></sl-assistant-panel>`;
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
    'sl-corner-lists': CornerListsElement;
  }
}
