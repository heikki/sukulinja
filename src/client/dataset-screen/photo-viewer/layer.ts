import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { Ask } from '@/client/common/components/ask';
import { boxFromStage } from '@/client/common/components/box-stage/geometry';
import {
  familyChoices,
  searchable
} from '@/client/common/components/person-pick/choices';
import { detailsOf } from '@/client/common/components/photo-details-form';
import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { photoHeader } from '@/client/common/state/corner/reminder-places';
import { targetOf } from '@/client/common/ui/event-target';
import type { Point, Transform, Viewport } from '@/client/common/ui/pan-zoom';
import type { Box, PhotoRow, TypedPhotoDetails } from '@/shared/types';

import { photoItems } from './menu';
import { boxedOn, newTagBox } from './photo-boxes';

import '@/client/common/components/ask';
import '@/client/common/components/box-stage/handles';
import '@/client/common/components/context-menu';
import '@/client/common/components/photo-details-form';
import '@/client/common/components/person-pick';

interface Popup {
  at: Point;
  onPending: boolean;
  onBox: number | null;
  portrait: boolean;
  // 'pick' chooses the person of a new Tag. 'relate' chooses a related person.
  show: 'menu' | 'pick' | 'relate';
}

// The Tag layer over the Photo.
//
// - It has the menu of a right-click (`openMenu`), the form of the title and
//   description of the Photo (`openTitle`), and the form of its Origin
//   (`openOrigin`).
// - It has the possible people for a new Tag or a new related person: the
//   family of the Selected person, or a person from a search. A related person
//   cannot be someone who is already on the Photo.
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
    sl-context-menu,
    sl-photo-details-form {
      pointer-events: auto;
    }

    input[type='file'] {
      display: none;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) photo: PhotoRow | null = null;
  @property({ attribute: false }) view: Transform | null = null;
  @property({ attribute: false }) size: Viewport | null = null;

  @state() private popup: Popup | null = null;
  @state() private describing = false;
  // The confirm of the delete of a Tag or the Photo shows there, as the Scan
  // viewer asks about its Box.
  private menuAt: Point | null = null;
  private readonly asking = new Asking(this);

  private get viewer() {
    return this.state.photoViewer;
  }

  // The menu and the search of a person are for a place on the shown Photo. So
  // they close when another Photo or file shows, for example after a drop.
  override willUpdate(changes: PropertyValues<this>) {
    const was = changes.get('photo');
    if (was !== undefined && was?.path !== this.photo?.path) this.popup = null;
  }

  // No menu opens when it has no items.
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

  // Closes the menu or the search of a person.
  closeMenu() {
    this.popup = null;
  }

  // The form suggests the Origins and the places of the dataset.
  openDetails() {
    this.state.photos.load();
    this.state.facts.loadPlaces();
    this.popup = null;
    this.describing = true;
  }

  private isPortrait(personId: number) {
    const person = this.state.tree.people.get().persons.get(personId);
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
        },
        relate: () => {
          this.popup = { ...popup, show: 'relate' };
        },
        details: () => {
          this.openDetails();
        },
        replace: () => {
          this.popup = null;
          this.renderRoot
            .querySelector<HTMLInputElement>('input[type=file]')
            ?.click();
        },
        remind: () => {
          this.remind();
        }
      }
    );
  }

  // The Reminders list holds its form.
  private remind() {
    this.popup = null;
    const { photo } = this;
    if (photo === null) return;
    const header = photoHeader(photo.title);
    this.state.reminders.draft({ photo: { photoId: photo.id, header } });
  }

  private readonly onPopupClose = () => {
    this.popup = null;
  };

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

  private relate(personId: number) {
    this.popup = null;
    void this.viewer.relate(personId);
  }

  // A new Tag can go to a related person. A related person can be no one on
  // the Photo.
  private renderPick(at: Point, relating: boolean) {
    const on = this.photo?.people ?? [];
    const left = relating ? new Set(on.map((p) => p.personId)) : boxedOn(on);
    const selected = this.state.selected.id.get();
    const people = this.state.tree.people.get();
    return html`<sl-person-pick
      .heading=${relating ? 'Who is related?' : 'Who is here?'}
      .at=${at}
      .relativesOf=${selected}
      .choices=${selected === null ? [] : familyChoices(selected, people, left)}
      .persons=${searchable(people.persons, left)}
      @pick=${(e: CustomEvent<{ id: number }>) => {
        if (relating) this.relate(e.detail.id);
        else this.tag(at, e.detail.id);
      }}
      @close=${this.onPopupClose}
    ></sl-person-pick>`;
  }

  private renderDetails() {
    const { photo } = this;
    if (!this.describing || photo === null) return nothing;
    return html`<sl-photo-details-form
      .details=${detailsOf(photo)}
      .path=${photo.path}
      .places=${this.state.facts.places.get()}
      .origins=${this.state.photos.origins.get()}
      .write=${async (details: TypedPhotoDetails) => {
        await this.viewer.describe(details);
      }}
      @closed=${() => {
        this.describing = false;
      }}
    ></sl-photo-details-form>`;
  }

  private renderPopup() {
    const { popup } = this;
    if (popup === null) return nothing;
    if (popup.show !== 'menu') {
      return this.renderPick(popup.at, popup.show === 'relate');
    }
    return html`<sl-context-menu
      .items=${this.items(popup)}
      .at=${popup.at}
      @close=${this.onPopupClose}
    ></sl-context-menu>`;
  }

  private pendingBox() {
    const mode = this.viewer.mode.get();
    return mode?.kind === 'tagging' ? mode.tag.box : null;
  }

  private renderBox() {
    const { view, size } = this;
    if (view === null || size === null) return nothing;
    return html`<sl-box-handles
      .box=${this.pendingBox()}
      .view=${view}
      .size=${size}
      @box-set=${(e: CustomEvent<Box>) => {
        this.viewer.setBox(e.detail);
      }}
    ></sl-box-handles>`;
  }

  private renderAsk() {
    const { viewer } = this;
    const kind = viewer.mode.get()?.kind;
    if (kind !== 'removing' && kind !== 'deleting') return nothing;
    const ask: Ask = {
      title: kind === 'deleting' ? 'Delete photo?' : 'Delete tag?',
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
        void this.asking.run(async () => {
          await viewer.save();
        });
      }}
    ></sl-ask>`;
  }

  // The picker of a new version of the Photo (ADR-0048).
  private renderPicker() {
    return html`<input
      type="file"
      accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.gif,.webp,.heic,.heif"
      @change=${(e: Event) => {
        const input = targetOf(e, HTMLInputElement);
        const files = [...(input.files ?? [])];
        input.value = '';
        void this.viewer.replaceWith(files);
      }}
    />`;
  }

  override render() {
    return html`${this.renderBox()} ${this.renderPopup()} ${this.renderAsk()}
    ${this.renderDetails()} ${this.renderPicker()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-photo-layer': PhotoLayerElement;
  }
}
