import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';

import { selectStyles } from '@/client/form-styles';
import { appState } from '@/client/state';
import type { AppState, PendingCite } from '@/client/state';
import { parentRows, treeOf } from '@/client/state/entry-people';
import type { ParentRow } from '@/client/state/entry-people';
import type { Lock } from '@/client/state/pending-entry';
import { boxOn } from '@/client/state/places';
import {
  ENTRY_EVENTS,
  eventLabel,
  eventRoles,
  isEntryEvent
} from '@/common/entry-events';
import type { EntryEvent, EntryRole } from '@/common/entry-events';
import { ownerRoles } from '@/common/entry-lock';
import { differenceWords, treeDifferences } from '@/common/entry-tree';

import { buttonStyles } from '../box-stage/styles';
import { formatName } from '../tree-view/renderer';
import { scanPaneStyles } from './edit-styles';
import type { FieldDetail, TickDetail } from './entry-fields';

import './edit';
import './entry-fields';

function stop(e: Event) {
  e.stopPropagation();
}

// The Change… of a saved kind or owner (ADR-0037).
function changeButton(what: string, onPress: (e: MouseEvent) => void) {
  return html`<button
    class="change"
    aria-label="Change ${what}"
    @click=${onPress}
  >
    Change…
  </button>`;
}

// A request to the viewer: pick a person for the Role, or with no Role for an
// Entry with no Roles. The pick opens at the press location in the window.
export interface ChooseDetail {
  role: string | null;
  at: { x: number; y: number };
}

// The Entry pane. It shows the kind and people of a new Entry, of the edited
// Entry of the source, or of a Church-book reference in a placement. Its
// Conversion makes an Entry (pending-change.ts). The pane is next to the scan,
// in place of People here while its Box is pending (ADR-0026). So the scan
// stays visible.
//
// - First comes its Event.
// - In a baptism or a marriage, a row for each Role follows, with its person or
//   none. A person can be chosen (`choose`, with a pick over the scan) or
//   removed.
// - In a burial or a household line, its one person follows.
// - Then come its fields and their changes to the tree (entry-fields.ts). Its
//   text is one of the fields. Sources of the person also change the text
//   (source-text.ts).
// - Cancel and Save are under them (edit.ts).
// - The pane cannot hide while the Box is pending.
@customElement('sl-scan-entry')
class ScanEntryElement extends SignalWatcher(LitElement) {
  static override styles = [
    scanPaneStyles,
    buttonStyles,
    css`
      .row.top {
        align-items: start;
      }

      /* The name and × of each parent, in line with those of the child. */
      .parents {
        display: grid;
        grid-template-columns: 1fr auto;
        grid-column: 2 / span 2;
        gap: 0.2rem 0.5rem;
        align-items: center;
      }

      .parents .none {
        grid-column: 1 / -1;
      }

      .row {
        display: grid;
        grid-template-columns: 4.75rem 1fr auto;
        gap: 0.5rem;
        align-items: center;
      }

      .role {
        color: var(--muted);
      }

      /* Its text aligns with the text of the fields, after their border
         and padding. */
      .name {
        padding-left: calc(0.5rem + 1px);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .differs {
        margin: 0;
        color: var(--caution);
        font-size: 0.85em;
      }

      .none {
        margin: 0;
        color: var(--muted);
        font-size: 0.85em;
      }

      button.choose {
        justify-self: start;
      }

      button.drop {
        border-color: transparent;
        background: none;
        color: var(--muted);
      }

      button.change {
        padding: 0;
        border: 0;
        background: none;
        color: var(--accent);
      }

      button.change:hover {
        text-decoration: underline;
      }

      /* Its label is over it, with the width of the pane. */
      label.text {
        display: grid;
        gap: 0.3rem;
      }

      textarea {
        min-width: 0;
        padding: 0.35rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--fg);
        font: inherit;
        line-height: 1.35;
        resize: none;
        overflow: auto hidden;
        white-space: pre;
      }

      select {
        grid-column: 2 / span 2;
        min-width: 0;
        padding: 0.35rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--fg);
        font: inherit;
      }
    `,
    // After the padding of the select, so the chevron keeps its space.
    selectStyles
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private get viewer() {
    return this.state.viewer;
  }

  // The pending Entry of the current draw. Each render sets it at its start.
  private shown!: PendingCite;

  override connectedCallback() {
    super.connectedCallback();
    for (const type of ['mousedown', 'wheel', 'dblclick', 'contextmenu']) {
      this.addEventListener(type, stop);
    }
  }

  // Their name from the tree. For a new person, the typed name.
  private nameOf(personId: number) {
    const fresh = this.shown.newcomers.find((n) => n.personId === personId);
    if (fresh !== undefined) {
      const { given, surname } = fresh.name;
      const name = `${given.trim()} ${surname.trim()}`.trim();
      return `${name === '' ? 'Someone' : name} (new)`;
    }
    const person = this.state.chart.people.get().persons.get(personId);
    return person === undefined ? 'Someone' : formatName(person);
  }

  private choose(e: MouseEvent, role: string | null) {
    const detail: ChooseDetail = { role, at: { x: e.clientX, y: e.clientY } };
    this.dispatchEvent(
      new CustomEvent('choose', { detail, bubbles: true, composed: true })
    );
  }

  private drop(personId: number) {
    this.viewer.entryForm.drop(personId);
  }

  // The saved state of the edited Entry, during an edit.
  private saved() {
    const pending = this.viewer.pending.get();
    return pending?.kind === 'edit' ? pending.editing : null;
  }

  // True when a part of the edited Entry shows as saved, because its Change… is
  // not pressed (ADR-0037). An empty kind is a choice, as in an edit.
  private locked(lock: Lock) {
    const saved = this.saved();
    if (saved === null || this.shown.unlocked?.includes(lock) === true) {
      return false;
    }
    return lock === 'owner' || saved.event !== null;
  }

  // The saved person of the owner Role (null: the one person of a burial or
  // household line). It shows as saved while it is locked. It is undefined for
  // none.
  private lockedOwner(role: string | null) {
    const saved = this.saved();
    if (saved === null || !this.locked('owner')) return undefined;
    const roles = ownerRoles({ event: saved.event, people: saved.was });
    return roles.find((r) => r.role === role)?.personId;
  }

  // Unlocks the owner for a change. The person picker opens for the Role. For a
  // one-person entry, the person shows with a remove button, and stays until
  // the removal.
  private changeOwner(e: MouseEvent, role: string | null) {
    this.viewer.entryForm.unlock('owner');
    if (role !== null) this.choose(e, role);
  }

  // Its person in an owner Role: as saved, with Change…, while locked.
  private renderOwner(role: string | null, personId: number) {
    if (this.lockedOwner(role) !== personId) return this.renderPerson(personId);
    return html`<span class="name">${this.nameOf(personId)}</span>
      ${changeButton(this.nameOf(personId), (e) => {
        this.changeOwner(e, role);
      })}`;
  }

  // A new choice of its Event, with its people after the change.
  private chooseEvent(event: EntryEvent) {
    this.viewer.entryForm.setEvent(event);
  }

  private renderPerson(personId: number) {
    return html`<span class="name">${this.nameOf(personId)}</span>
      <button
        class="drop"
        aria-label="Take ${this.nameOf(personId)} out"
        @click=${() => {
          this.drop(personId);
        }}
      >
        ×
      </button>`;
  }

  // The choice of its Event. No choice means that the Book did not give it.
  // After a save, it shows as text with Change… (ADR-0037).
  private renderEvent() {
    const { event } = this.shown;
    if (event !== null && this.locked('kind')) {
      return html`<div class="row">
        <span class="role">Kind</span>
        <span class="name">${eventLabel(event)}</span>
        ${changeButton('kind', () => {
          this.viewer.entryForm.unlock('kind');
        })}
      </div>`;
    }
    return html`${this.renderEventSelect()}`;
  }

  private renderEventSelect() {
    const { event } = this.shown;
    return html`<div class="row">
      <span class="role">Kind</span>
      <select
        aria-label="Kind of entry"
        @change=${(e: Event) => {
          const { value } = e.target as HTMLSelectElement;
          if (!isEntryEvent(value)) return;
          this.chooseEvent(value);
        }}
      >
        ${event === null ? html`<option selected>Choose…</option>` : nothing}
        ${ENTRY_EVENTS.map(
          (e) =>
            html`<option value=${e.event} ?selected=${e.event === event}>
              ${e.label}
            </option>`
        )}
      </select>
    </div>`;
  }

  // A row for each Role, with its person or a button for a choice.
  private renderRoles(roles: readonly EntryRole[]) {
    return roles.map(({ role, label }) => {
      const named = this.shown.people.find((p) => p.role === role);
      return html`<div class="row">
        <span class="role">${label}</span>
        ${
          named === undefined
            ? html`<button
                  class="choose"
                  @click=${(e: MouseEvent) => {
                    this.choose(e, role);
                  }}
                >
                  Choose…
                </button>
                <span></span>`
            : this.renderOwner(role, named.personId)
        }
      </div>`;
    });
  }

  // A baptism: its child, with a choice or a removal. Then the parents of the
  // child in the tree: each with a remove button (`drop`), or an add button
  // with a pick over the scan (`choose`).
  private renderBaptism() {
    const child = this.shown.people.find((p) => p.role === 'CHIL');
    return html`<div class="row">
        <span class="role">Child</span>
        ${
          child === undefined
            ? html`<button
                  class="choose"
                  @click=${(e: MouseEvent) => {
                    this.choose(e, 'CHIL');
                  }}
                >
                  Choose…
                </button>
                <span></span>`
            : this.renderOwner('CHIL', child.personId)
        }
      </div>

      <div class="row top">
        <span class="role">Parents</span>
        <div class="parents">
          ${
            child === undefined
              ? html`<span class="none">Choose the child first.</span>`
              : parentRows(
                  this.shown.people,
                  this.state.chart.people.get()
                ).map((p) => this.renderParent(p))
          }
        </div>
      </div>
      ${this.renderUnplaced(eventRoles('CHR'))}`;
  }

  // The people in it with no Role, because the tree could not place them.
  private renderUnplaced(roles: readonly EntryRole[]) {
    const known = new Set(roles.map((r) => r.role));
    return this.shown.people
      .filter((p) => p.role === null || !known.has(p.role))
      .map(
        (p) =>
          html`<div class="row">
            <span class="role">Also</span>${this.renderPerson(p.personId)}
          </div>`
      );
  }

  // A parent with a remove button, or an add button with a pick over the scan.
  private renderParent({ role, personId, named }: ParentRow) {
    if (personId !== null && named) return this.renderPerson(personId);
    return html`<button
        class="choose"
        @click=${(e: MouseEvent) => {
          this.choose(e, role);
        }}
      >
        Add ${role === 'FATH' ? 'father' : 'mother'}…
      </button>
      <span></span>`;
  }

  // Its one person, or a button for a choice. An Entry from before this rule,
  // with more people, shows all of them.
  private renderOnePerson() {
    const { people } = this.shown;
    if (people.length > 0) {
      return html`${people.map(
        (p) =>
          html`<div class="row">
            <span class="role">Person</span
            >${this.renderOwner(null, p.personId)}
          </div>`
      )}`;
    }
    return html`<div class="row">
      <span class="role">Person</span>
      <button
        class="choose"
        @click=${(e: MouseEvent) => {
          this.choose(e, null);
        }}
      >
        Choose…
      </button>
      <span></span>
    </div>`;
  }

  private renderPeople() {
    const { event } = this.shown;
    if (event === 'CHR') return this.renderBaptism();
    const roles = eventRoles(event);
    if (roles.length === 0) return this.renderOnePerson();
    return html`${this.renderRoles(roles)}${this.renderUnplaced(roles)}`;
  }

  // The differences between the edited Entry and the tree, after a change of
  // the tree (ADR-0037). The pane shows them but does not correct them, because
  // the app cannot know which side is wrong.
  private renderDifferences() {
    if (this.saved() === null) return nothing;
    const tree = treeOf(this.state.chart.people.get());
    const said = treeDifferences(this.shown, tree);
    return said.map(
      (d) =>
        html`<p class="differs">
          ${differenceWords(d, (id) => this.nameOf(id))}
        </p>`
    );
  }

  // The heading names the action of Save. A reference with its Box already on
  // this Image gets an edit. A Box from Vision Match gets a confirm.
  private heading(kind: 'place' | 'new' | 'edit') {
    if (kind === 'new') return 'New entry';
    if (kind === 'edit') return 'Edit entry';
    const link = this.viewer.source.get()?.link;
    const volume = this.viewer.volume.get();
    if (link?.precision !== 'entry' || volume === null) return 'Place entry';
    const on = { volumeId: volume.id, image: this.viewer.image.get() };
    if (boxOn(link, on) === null) return 'Place entry';
    return link.certainty === 'match' ? 'Confirm match' : 'Edit entry';
  }

  // Its text, the Transcription, to read and change. It has the height of its
  // text, with at least four rows. Its lines do not wrap, and scroll to the
  // side.
  private renderText(text: string) {
    return html`<label class="text">
      <span class="role">Text</span>
      <textarea
        rows="4"
        wrap="off"
        .value=${text}
        placeholder="What the entry says"
        @input=${(e: Event) => {
          this.viewer.entryForm.setText(
            (e.target as HTMLTextAreaElement).value
          );
        }}
      ></textarea>
    </label>`;
  }

  // Grows or shrinks the text field to its text, with its border and scrollbar.
  // This runs after the render of the fields around it.
  protected override updated() {
    const fields = this.renderRoot.querySelector('sl-entry-fields');
    void (fields?.updateComplete ?? Promise.resolve()).then(() => {
      this.fitText();
    });
  }

  private fitText() {
    const area = this.renderRoot.querySelector('textarea');
    if (area === null) return;
    area.style.height = 'auto';
    const border = area.offsetHeight - area.clientHeight;
    area.style.height = `${area.scrollHeight + border}px`;
  }

  override render() {
    const pending = this.viewer.pending.get();
    if (pending === null) return nothing;
    const cite = pending.cite;
    this.shown = cite;
    return html`
      <h2>${this.heading(pending.kind)}</h2>
      <div class="body">
        ${this.renderEvent()} ${this.renderPeople()} ${this.renderDifferences()}
        ${
          cite.event === null
            ? this.renderText(cite.text)
            : html`<sl-entry-fields
                .event=${cite.event}
                .fields=${cite.fields}
                .ticks=${cite.ticks}
                .offers=${this.viewer.entryForm.offers.get()}
                @set-field=${(e: CustomEvent<FieldDetail>) => {
                  this.viewer.entryForm.setField(e.detail.key, e.detail.text);
                }}
                @tick=${(e: CustomEvent<TickDetail>) => {
                  this.viewer.entryForm.setTick(e.detail.key, e.detail.on);
                }}
              >
                ${this.renderText(cite.text)}
              </sl-entry-fields>`
        }
        ${
          cite.event === null
            ? html`<p class="none">Choose what kind of entry it is.</p>`
            : cite.people.length === 0
              ? html`<p class="none">Name someone in it.</p>`
              : nothing
        }
        <sl-scan-edit></sl-scan-edit>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-entry': ScanEntryElement;
  }
}
