import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { visionModel } from '@/client/assistant-choices';
import { assistantOn } from '@/client/assistant-flag';
import { ApiError } from '@/client/dataset-api';
import type { Point, Transform } from '@/client/pan-zoom';
import { appState } from '@/client/state';
import type { AppState, LinkOpen } from '@/client/state';
import { withChild } from '@/client/state/entry-people';
import { CLAUDE_MODELS } from '@/common/assistant-choices';
import type { Box, PersonName } from '@/common/types';

import type { Ask } from '../ask';
import { boxFromStage } from '../box-stage/geometry';
import { searchable } from '../person-search/choices';
import { placesHere } from '../reminders-list/places';
import { alsoCiting } from './also';
import { entriesOn } from './citations';
import { scanLayerStyles } from './edit-styles';
import { newEntryBox } from './frame';
import type { Frame } from './frame';
import { linkItems } from './menu';
import { pickFor, rolePickLabel } from './role-pick';
import { renderVolumeChange } from './volume-change';

import '../ask';
import '../box-stage/handles';
import '../context-menu';
import '../person-search/pick';

// The result of a right-click: the menu, or the Volumes from it. Or the people
// for the Role of a new entry (or for no Role), in a list or a search.
type Popup =
  | {
      at: Point;
      onBox: boolean;
      show: 'menu' | 'volumes' | 'unchecked';
      // With `unchecked`: the requested Vision Match.
      locate?: () => void;
    }
  | { at: Point; show: 'pick'; role: string | null };

// The distance from the right edge of the stage for a pick from the Entry pane:
// the width of its search (person-search/pick.ts) and a margin.
const PICK_PX = 16 * 16 + 8;

// The edit layer of the Link of the current source over the scan.
//
// - It has the menu of a right-click (`openMenu`), and the Volumes from it.
// - It puts a new entry Box at the menu location. The Box is for the source, or
//   for a new Citation of a person. That person is from the family of the
//   Selected person or from a search.
// - It has the pending Box, with handles to move and resize it.
// - Presses on its own items stay here, so they do not pan the scan. At other
//   places, the scan pans as usual.
// - `canEdit` is false until the full Image shows, because the Boxes use its
//   frame.
@customElement('sl-scan-layer')
class ScanLayerElement extends SignalWatcher(LitElement) {
  static override styles = scanLayerStyles;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) view: Transform | null = null;
  @property({ attribute: false }) frame: Frame | null = null;
  @property({ type: Boolean }) canEdit = false;
  // The people of the dataset, for the names of the citations.
  private get persons() {
    return this.state.chart.people.get().persons;
  }

  @state() private popup: Popup | null = null;

  // The width of the Image, for the page of a Box in a spread (ADR-0039).
  protected override willUpdate(changed: PropertyValues<this>) {
    if (changed.has('frame')) {
      this.state.viewer.setImageWidth(this.frame?.size.width ?? null);
    }
  }
  // The last location of the menu of the Box of the source. The question about
  // the removal or the confirm of the Box shows there. Null puts it in the
  // centre.
  private boxMenuAt: Point | null = null;
  // The removal of the Box, and the words of the server for a refusal.
  @state() private discardBusy = false;
  @state() private discardRefused: string | null = null;

  // The menu at `at` on the stage. `onBox` is true on the entry Box of the
  // source, which has its own menu. No menu opens over a Volume on a replaced
  // Astia filming, because it is read-only.
  openMenu(at: Point, onBox: boolean) {
    if (this.viewer.oldFilming.get()) return;
    if (onBox) {
      this.boxMenuAt = at;
      this.discardRefused = null;
    }
    this.popup = { at, onBox, show: 'menu' };
  }

  // The pick of a person for the Role of the pending Entry, at the press
  // location `client` in the window. The pick stays on the stage
  // (entry-form.ts).
  openPick(client: Point, role: string | null) {
    const box = this.getBoundingClientRect();
    const at = {
      x: Math.max(0, Math.min(client.x - box.left, box.width - PICK_PX)),
      y: client.y - box.top
    };
    this.popup = { at, show: 'pick', role };
  }

  // Closes an open menu or pick over the scan, as a press at another place
  // does.
  closePopup() {
    this.popup = null;
  }

  // A Volume on a replaced Astia filming is read-only until the switch.
  private get editable() {
    return this.canEdit && !this.viewer.oldFilming.get();
  }

  private get viewer() {
    return this.state.viewer;
  }

  private readonly onPopupClose = () => {
    this.popup = null;
  };

  // A new entry Box at `at` on the stage, with the size of the other entries of
  // the Image. It is null until the full Image shows.
  private newBoxAt(at: Point) {
    const { view, frame } = this;
    if (view === null || frame === null) return null;
    const point = boxFromStage(
      { left: at.x, top: at.y, width: 0, height: 0 },
      view
    );
    const rows = this.viewer.citations.get();
    const others = Array.isArray(rows)
      ? entriesOn(rows, this.viewer.image.get()).map((e) => e.box)
      : [];
    return newEntryBox({ x: point.left, y: point.top }, others, frame.size);
  }

  // Starts an unsaved Box at `at` for the entry of the source, ready to move
  // and resize. The Entry pane opens with its data, as for Place entry.
  private placeBox(at: Point) {
    const box = this.newBoxAt(at);
    if (box !== null) this.viewer.placeEntry(box);
  }

  // Opens the Box of the source for an adjustment. For a reference, the Entry
  // pane opens with it.
  private editBox() {
    const box = this.viewer.boxHere.get();
    if (box !== null) this.viewer.placeEntry(box);
  }

  // Starts an unsaved Box at `at` for a new Entry. The Entry pane opens
  // empty, as for New entry.
  private newEntry(at: Point) {
    this.popup = null;
    const box = this.newBoxAt(at);
    if (box !== null) this.viewer.newEntry(box);
  }

  // The possible people for the Role (`label`). In a baptism with a child or a
  // parent, they come from the tree. Else they are the family of the Selected
  // person and the search. The people in `notNamable` are never possible.
  private renderPick(at: Point, role: string | null) {
    const selected = this.state.selected.id.get();
    const named = this.namedNow();
    const left = this.viewer.entryForm.notNamable.get();
    const event = this.eventNow();
    const ix = this.state.chart.people.get();
    const pick = pickFor({ event, role, named }, ix, selected, left);
    return html`<sl-person-pick
      .heading=${rolePickLabel(event, role)}
      .at=${at}
      .newOne=${pick.newOne}
      .search=${pick.search}
      .choices=${pick.choices}
      .persons=${searchable(this.persons, left)}
      @pick=${(e: CustomEvent<{ id: number }>) => {
        this.popup = null;
        this.named(e.detail.id, role);
      }}
      @pick-new=${(e: CustomEvent<PersonName>) => {
        this.popup = null;
        this.named(this.viewer.entryForm.nameNew(e.detail), role);
      }}
      @close=${this.onPopupClose}
    ></sl-person-pick>`;
  }

  // A pick for the Role. The child of a baptism brings their parents from the
  // tree, in place of the earlier parents.
  private named(personId: number, role: string | null) {
    const people = this.namedNow();
    if (role === 'CHIL' && this.eventNow() === 'CHR') {
      const ix = this.state.chart.people.get();
      this.viewer.entryForm.setPeople(withChild(people, personId, ix));
    } else this.viewer.entryForm.setInEntry({ personId, role });
  }

  // The Event of the pending Entry, if chosen.
  private eventNow() {
    const pending = this.viewer.pending.get();
    return pending === null ? null : pending.cite.event;
  }

  // The current people of the pending Entry.
  private namedNow() {
    const pending = this.viewer.pending.get();
    return pending === null ? [] : pending.cite.people;
  }

  // A Reminder on the shown Image and the Selected person. The Reminders list
  // holds its form.
  private remind() {
    const places = placesHere(this.state);
    if (places === null) return;
    this.popup = null;
    this.state.reminders.draft(places);
  }

  // The locate of the estimates on the Image with Vision Match, while the
  // Assistant is on. Settings holds its key and model next to it (ADR-0029).
  private visionItem() {
    if (!assistantOn.get()) return {};
    const model = visionModel.get();
    const label = CLAUDE_MODELS.find((m) => m.id === model)?.label ?? model;
    const shown = this.popup;
    // On a Volume with page numbers that are not marked as checked, it asks
    // first (Heikki, 2026-11-19). Its estimates count from them.
    const asking = (locate: () => void) =>
      this.askUnchecked.bind(this, shown, locate);
    return {
      locate: {
        model: label,
        run: asking(() => {
          void this.viewer.findAllByVision(model);
        }),
        runVolume: asking(() => {
          void this.viewer.findAllInVolumeByVision(model);
        })
      }
    };
  }

  private askUnchecked(shown: Popup | null, locate: () => void) {
    if (this.viewer.pages.locked.get() || shown?.show !== 'menu') {
      this.popup = null;
      locate();
      return;
    }
    this.popup = { ...shown, show: 'unchecked', locate };
  }

  private renderPopup() {
    const { popup } = this;
    if (popup === null) return nothing;
    if (popup.show === 'pick') return this.renderPick(popup.at, popup.role);
    const { at, onBox, show } = popup;
    if (show === 'unchecked' && popup.locate !== undefined) {
      return this.renderUncheckedWarning(at, popup.locate);
    }
    if (show === 'volumes') {
      return renderVolumeChange(this.viewer, this.onPopupClose);
    }
    const items = linkItems(
      this.viewer,
      { onBox, canBox: this.editable },
      {
        chooseVolume: () => {
          this.popup = { at, onBox, show: 'volumes' };
        },
        placeBox: () => {
          this.placeBox(at);
        },
        editBox: () => {
          this.editBox();
        },
        cite: () => {
          this.newEntry(at);
        },
        remind: () => {
          this.remind();
        },
        ...this.visionItem()
      }
    );
    return html`<sl-context-menu
      .items=${items}
      .at=${at}
      @close=${this.onPopupClose}
    ></sl-context-menu>`;
  }

  // The question before Vision Match on a Volume with page numbers that are not
  // marked as checked: locate anyway, or not.
  private renderUncheckedWarning(at: Point, locate: () => void) {
    const ask: Ask = {
      title: 'Locate anyway?',
      text: "This Volume's page numbers aren't marked checked; the estimates count from them.",
      step: 'Locate',
      tone: 'primary'
    };
    return html`<sl-ask
      .ask=${ask}
      .at=${at}
      @cancel=${this.onPopupClose}
      @confirm=${() => {
        this.onPopupClose();
        locate();
      }}
    ></sl-ask>`;
  }

  // The pending Box, to move and resize.
  private renderBox() {
    const { view, frame } = this;
    if (frame === null || !this.editable) return nothing;
    const pending = this.viewer.boxPending.get()
      ? this.viewer.boxHere.get()
      : null;
    return html`<sl-box-handles
      .box=${pending}
      .view=${view}
      .size=${frame.size}
      @box-set=${(e: CustomEvent<Box>) => {
        this.viewer.setBox(e.detail);
      }}
    ></sl-box-handles>`;
  }

  override render() {
    return html`${this.renderBox()} ${this.renderPopup()}
    ${this.renderDiscard()} ${this.renderConfirming()}`;
  }

  // The question about the removal of the Box of the source, with the name of
  // its menu item, at the location of the menu. It is the discard of a Match or
  // a Conversion, with the other people of the Conversion. Or it is the delete
  // of a Citation from the app, with its Entry.
  private renderDiscard() {
    const { viewer } = this;
    const source = viewer.source.get();
    if (!viewer.discarding.get() || source === null) return nothing;
    const ask = this.discardAsk(source);
    return html`<sl-ask
      .ask=${ask}
      .at=${this.boxMenuAt}
      .busy=${this.discardBusy ? `${ask.step === 'Delete' ? 'Deleting' : 'Discarding'}…` : null}
      .refused=${this.discardRefused}
      @cancel=${() => {
        this.discardRefused = null;
        viewer.cancel();
      }}
      @confirm=${() => {
        void this.confirmDiscard();
      }}
    ></sl-ask>`;
  }

  private discardAsk(source: LinkOpen): Ask {
    const { entry } = this.viewer;
    if (entry.deletes.get()) {
      const n = entry.people.get().length;
      return n > 1
        ? {
            title: 'Delete entry?',
            text: `The entry and all ${n} citations of it are deleted.`,
            step: 'Delete',
            tone: 'danger'
          }
        : {
            title: 'Delete citation?',
            step: 'Delete',
            tone: 'danger'
          };
    }
    const match = entry.kind.get() === 'match';
    const names = alsoCiting(this.state, source);
    return {
      title: match ? 'Discard match?' : 'Discard mark?',
      // All people that cite the record share the Conversion, so it also goes
      // for them.
      text: names.length === 0 ? undefined : `Also for ${names.join(', ')}.`,
      step: 'Discard',
      tone: 'danger'
    };
  }

  private async confirmDiscard() {
    this.discardBusy = true;
    this.discardRefused = null;
    try {
      await this.viewer.confirmDiscard();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.discardRefused = err.message;
    } finally {
      this.discardBusy = false;
    }
  }

  // The confirm of a Match from the menu of its Box, at the location of the
  // menu. It shows the save, and the reason for a refusal, for a new try.
  private renderConfirming() {
    const confirming = this.viewer.confirming.get();
    if (confirming === null) return nothing;
    const refused = confirming === 'saving' ? null : confirming.refused;
    const ask: Ask = {
      title: refused === null ? 'Confirming match' : "Couldn't confirm",
      step: 'Try again',
      tone: 'primary'
    };
    return html`<sl-ask
      .ask=${ask}
      .at=${this.boxMenuAt}
      .busy=${refused === null ? 'Confirming…' : null}
      .refused=${refused}
      @cancel=${() => {
        this.viewer.cancel();
      }}
      @confirm=${() => {
        void this.viewer.confirmSource();
      }}
    ></sl-ask>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-layer': ScanLayerElement;
  }
}
