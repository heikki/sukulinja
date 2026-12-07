import { html } from 'lit';

import type { AppState } from '@/client/common/state';
import { headerOf } from '@/client/common/state/corner/reminder-places';
import type { ChangeOn, On, Reminder } from '@/shared/types';

// The target is null when the click goes nowhere.
interface OnLine {
  text: string;
  to: ChangeOn | null;
}

// An Image from an earlier filming goes nowhere. A Reminder on nothing has
// none.
export function onLines(state: AppState, reminder: Reminder): OnLine[] {
  const { on } = reminder;
  if (on === null) return [];
  const header = headerOf(state, reminder);
  if (on.kind === 'person' || on.kind === 'photo') {
    return [{ text: header[0] ?? '', to: on }];
  }
  const image = { text: header.at(-1) ?? '', to: on.stale ? null : on };
  if (on.personId === null) return [image];
  const about: On = { kind: 'person', personId: on.personId };
  return [{ text: header[0] ?? '', to: about }, image];
}

// Each line with a target is a button that sends `go`, which bubbles out of the
// list.
export function renderLines(lines: OnLine[], stale: boolean) {
  return html`<div class="lines">
    ${lines.map(({ text, to }) => {
      if (to === null) {
        return html`<div>
          ${text}${
            stale ? html`<span class="chip">From an earlier filming</span>` : ''
          }
        </div>`;
      }
      return html`<div>
        <button
          class="go"
          title=${text}
          @click=${(e: Event) => {
            e.currentTarget?.dispatchEvent(
              new CustomEvent('go', {
                detail: to,
                bubbles: true,
                composed: true
              })
            );
          }}
        >
          ${text}
        </button>
      </div>`;
    })}
  </div>`;
}
