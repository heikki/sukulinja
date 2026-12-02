import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import { gedcomDate } from '@/common/dates';
import type { FactRow, PersonDetails, PersonRow } from '@/common/types';

import '../person-form/name';

import { formatName } from '../tree-view/renderer';
import { silhouette } from '../tree-view/silhouette';
import { factLabel } from './helpers';
import { personHeaderStyles } from './styles';

// Birth and death, or else christening and burial.
const BORN = ['BIRT', 'CHR', 'BAPM'];
const DIED = ['DEAT', 'BURI', 'CREM'];

interface Line {
  label: string;
  text: string;
  // No known date: "unknown", in the muted colour.
  unknown?: boolean;
}

function unknownLine(label: string): Line {
  return { label, text: 'unknown', unknown: true };
}

// The date of the first of `tags` with a date. Facts shows the places. A Fact
// without a date, as a death often is ("DEAT Y"), still shows that it occurred,
// with an unknown date.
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

// A year, or unknown when it `happened` without a year.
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

// The marked face after its crop, or the whole photo when no face is marked.
function renderPortrait(p: PersonRow, photo: string | null) {
  return photo === null
    ? html`<svg class="portrait" viewBox="-1 -1 2 2" aria-hidden="true">
        ${silhouette(p.sex, 0, 0, 1)}
      </svg>`
    : html`<img class="portrait" src=${photo} alt="" />`;
}

// Clicks on the name and its form stay here, because a click on the header of
// the dock collapses the dock.
function stop(e: Event) {
  e.stopPropagation();
}

// The person of the dock, in its header: their portrait as the chart draws it,
// their name, and their birth and death after the details of the Selected
// person come. A click on the name opens a modal for the name and sex.
@customElement('sl-person-header')
class PersonHeaderElement extends SignalWatcher(LitElement) {
  static override styles = personHeaderStyles;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) person: PersonRow | null = null;
  // Their portrait from the avatar cache of the chart.
  @property({ attribute: false }) photo: string | null = null;

  // The person in the name form.
  @state() private editing: number | null = null;

  override render() {
    const p = this.person;
    if (p === null) return nothing;
    const details = this.state.selected.details.get();
    const lines = linesOf(p, details).filter((l) => l !== null);
    return html`
      ${renderPortrait(p, this.photo)}
      <div class="who">
        <button
          class="name"
          title="Change the name"
          @click=${(e: Event) => {
            stop(e);
            this.editing = p.id;
          }}
        >
          ${formatName(p)}
        </button>
        <dl>
          ${lines.map(
            (l) =>
              html`<dt>${l.label}</dt>
                <dd class=${l.unknown === true ? 'unknown' : ''}>${l.text}</dd>`
          )}
        </dl>
      </div>
      ${
        this.editing === p.id
          ? html`<sl-name-form
              .person=${p}
              @click=${stop}
              @closed=${() => {
                this.editing = null;
              }}
            ></sl-name-form>`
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
