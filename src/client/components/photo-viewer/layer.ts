import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/asking';
import type { Point, Transform, Viewport } from '@/client/pan-zoom';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type { Box, PhotoRow } from '@/common/types';

import type { Ask } from '../ask';
import { boxFromStage } from '../box-stage/geometry';
import { familyChoices, searchable } from '../person-search/choices';
import { photoItems } from './menu';
import { boxedOn, newTagBox } from './photo-boxes';

import '../ask';
import '../box-stage/handles';
import '../context-menu';
import '../person-search/pick';

// The location of the menu of a right-click: on the pending Box, on the Box of
// a person, or at another place. It also has whether the Photo of that Box is
// their portrait, and whether it shows the menu or the people for a Tag.
interface Popup {
  at: Point;
  onPending: boolean;
  onBox: number | null;
  portrait: boolean;
  show: 'menu' | 'pick';
}

// The Tag layer over the Photo.
//
// - It has the menu of a right-click (`openMenu`).
// - It has the possible people for a new Tag: the family of the Selected
//   person, or a person from a search.
// - It has the Box of the pending Tag, with handles to move and resize it.
// - Presses on its own items stay here, so they do not pan the Photo. At other
//   places, the Photo pans as usual.
// - `size` is null until the Photo shows. The Boxes use the pixels of the
//   Photo.
@customElement('sl-photo-layer')
class PhotoLayerElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    sl-ask,
    sl-context-menu {
      pointer-events: auto;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) photo: PhotoRow | null = null;
  @property({ attribute: false }) view: Transform | null = null;
  @property({ attribute: false }) size: Viewport | null = null;

  @state() private popup: Popup | null = null;
  // The location of the last menu. The confirm of the delete of a Tag or the
  // Photo shows there, as the Scan viewer asks about its Box.
  private menuAt: Point | null = null;
  private readonly asking = new Asking(this);

  private get viewer() {
    return this.state.photoViewer;
  }

  // The menu at `at` on the stage, on the target of `on`: the pending Box, or
  // the key of the Box of a person. No menu opens when it has no items.
  openMenu(at: Point, on: { pending: boolean; key: string | null }) {
    const person = on.key === null ? null : Number(on.key);
    const boxed = this.photo?.people.find(
      (p) => p.personId === person && p.box !== null
    );
    const popup: Popup = {
      at,
      onPending: on.pending,
      onBox: boxed?.personId ?? null,
      portrait: boxed !== undefined && this.isPortrait(boxed.personId),
      show: 'menu'
    };
    this.menuAt = at;
    this.popup = this.items(popup).length === 0 ? null : popup;
  }

  // True when the Photo is already the portrait of the person in the chart.
  private isPortrait(personId: number) {
    const person = this.state.chart.people.get().persons.get(personId);
    return person !== undefined && person.photo_path === this.photo?.path;
  }

  private items(popup: Popup) {
    return photoItems(
      this.viewer,
      {
        onPending: popup.onPending,
        onBox: popup.onBox,
        portrait: popup.portrait,
        canTag: this.size !== null && this.view !== null
      },
      {
        tag: () => {
          this.popup = { ...popup, show: 'pick' };
        }
      }
    );
  }

  private readonly onPopupClose = () => {
    this.popup = null;
  };

  // A pending Tag for the person, with its Box at `at` on the stage.
  private tag(at: Point, personId: number) {
    this.popup = null;
    const { view, size, photo } = this;
    if (view === null || size === null || photo === null) return;
    const point = boxFromStage(
      { left: at.x, top: at.y, width: 0, height: 0 },
      view
    );
    const others = photo.people.flatMap((p) => (p.box === null ? [] : [p.box]));
    this.viewer.tagFor(
      personId,
      newTagBox({ x: point.left, y: point.top }, others, size)
    );
  }

  // The family of the Selected person and the search, without the people that
  // are already marked on the Photo.
  private renderPick(at: Point) {
    const left = boxedOn(this.photo?.people ?? []);
    const selected = this.state.selected.id.get();
    const people = this.state.chart.people.get();
    return html`<sl-person-pick
      .heading=${'Who is here?'}
      .at=${at}
      .relativesOf=${selected}
      .choices=${selected === null ? [] : familyChoices(selected, people, left)}
      .persons=${searchable(people.persons, left)}
      @pick=${(e: CustomEvent<{ id: number }>) => {
        this.tag(at, e.detail.id);
      }}
      @close=${this.onPopupClose}
    ></sl-person-pick>`;
  }

  private renderPopup() {
    const { popup } = this;
    if (popup === null) return nothing;
    if (popup.show === 'pick') return this.renderPick(popup.at);
    return html`<sl-context-menu
      .items=${this.items(popup)}
      .at=${popup.at}
      @close=${this.onPopupClose}
    ></sl-context-menu>`;
  }

  // The Box of the pending Tag, to move and resize.
  private renderBox() {
    const { view, size } = this;
    if (view === null || size === null) return nothing;
    return html`<sl-box-handles
      .box=${this.viewer.pending.get()?.box ?? null}
      .view=${view}
      .size=${size}
      @box-set=${(e: CustomEvent<Box>) => {
        this.viewer.setBox(e.detail);
      }}
    ></sl-box-handles>`;
  }

  // The delete of a Tag or the Photo. It asks first, as every removal does.
  private renderAsk() {
    const { viewer } = this;
    const removing = viewer.removing.get();
    if (removing === null && !viewer.deleting.get()) return nothing;
    const ask: Ask = {
      title: removing === null ? 'Delete photo?' : 'Delete tag?',
      step: 'Delete',
      tone: 'danger'
    };
    return html`<sl-ask
      .ask=${ask}
      .at=${this.menuAt}
      .busy=${this.asking.busy ? 'Deleting…' : null}
      .refused=${this.asking.refused}
      @cancel=${() => {
        this.asking.forget();
        viewer.cancel();
      }}
      @confirm=${() => {
        void this.asking.run(() => viewer.save());
      }}
    ></sl-ask>`;
  }

  override render() {
    return html`${this.renderBox()} ${this.renderPopup()} ${this.renderAsk()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-layer': PhotoLayerElement;
  }
}
