import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { silhouette } from '@/client/common/ui/avatars/silhouette';
import { gedcomDate } from '@/shared/dates';
import type { FactRow, PersonDetails, PersonRow } from '@/shared/types';

import '@/client/common/components/person-form/edit';

import { factLabel } from './helpers';
import { personHeaderStyles } from './styles';

// Birth and death, or else christening and burial.
const BORN = ['BIRT', 'CHR', 'BAPM'];
const DIED = ['DEAT', 'BURI', 'CREM'];

interface Line {
  label: string;
  text: string;
  unknown?: boolean;
}

function unknownLine(label: string): Line {
  return { label, text: 'unknown', unknown: true };
}

// Facts shows the places. A Fact without a date, as a death often is ("DEAT
// Y"), still shows that it occurred, with an unknown date.
function lineOf(facts: FactRow[], tags: string[]): Line | null {
  let bare: Line | null = null;
  for (const tag of tags) {
    const f = facts.find((x) => x.tag === tag);
    if (f === undefined) continue;
    const date = f.date === null ? '' : gedcomDate(f.date);
    if (date !== '') return { label: factLabel(f), text: date };
    bare ??= unknownLine(factLabel(f));
  }
  return bare;
}

function yearLine(label: string, year: number | null, happened: boolean) {
  if (!happened) return null;
  return year === null ? unknownLine(label) : { label, text: String(year) };
}

// Everyone has a birth, so birth always has a line. It is unknown when nothing
// about it is known. Death has a line only when it is recorded. Until the first
// details come, the years from the chart show.
function linesOf(person: PersonRow, details: PersonDetails | null) {
  const [born, died] =
    details?.id === person.id
      ? [lineOf(details.facts, BORN), lineOf(details.facts, DIED)]
      : [
          yearLine('Birth', person.birth_year, person.birth_year !== null),
          yearLine('Death', person.death_year, person.died)
        ];
  return [born ?? unknownLine('Birth'), died];
}

function renderPortrait(p: PersonRow, photo: string | null) {
  return photo === null
    ? html`<svg class="portrait" viewBox="-1 -1 2 2" aria-hidden="true">
        ${silhouette(p.sex, 0, 0, 1)}
      </svg>`
    : html`<img class="portrait" src=${photo} alt="" />`;
}

// The whole area of the portrait, the name and the lines is one button. A
// click on it opens a modal for the name, sex and dates. The modal shows when
// the details of the person are ready. A button holds only phrasing content,
// so the lines are spans in a grid and not a list.
@customElement('sl-person-header')
class PersonHeaderElement extends SignalWatcher(LitElement) {
  static override styles = personHeaderStyles;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) person: PersonRow | null = null;
  @property({ attribute: false }) photo: string | null = null;

  @state() private editing: number | null = null;

  override render() {
    const p = this.person;
    if (p === null) return nothing;
    const details = this.state.selected.details.get();
    const lines = linesOf(p, details).filter((l) => l !== null);
    return html`
      <button
        class="edit"
        title="Edit the name and dates"
        @click=${() => {
          this.editing = p.id;
        }}
      >
        ${renderPortrait(p, this.photo)}
        <span class="who">
          <span class="name">${formatName(p)}</span>
          <span class="lines">
            ${lines.map(
              (l) =>
                html`<span class="label">${l.label}</span>
                  <span class="value ${l.unknown === true ? 'unknown' : ''}"
                    >${l.text}</span
                  >`
            )}
          </span>
        </span>
      </button>
      ${
        this.editing === p.id && details?.id === p.id
          ? html`<sl-person-edit-form
              .person=${p}
              .details=${details}
              @closed=${() => {
                this.editing = null;
              }}
            ></sl-person-edit-form>`
          : nothing
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-header': PersonHeaderElement;
  }
}
