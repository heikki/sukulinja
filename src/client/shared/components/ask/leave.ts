import { html } from 'lit';

import './index';

import type { Ask } from './index';

// Asks before a move away from an unsaved edit, as for the other steps of the
// app. It does not name the changes. Cancel (also Esc or a press outside)
// continues the edit. Discard drops the changes and continues the move.
export function renderLeaveAsk({
  keep,
  discard
}: {
  keep: () => void;
  discard: () => void;
}) {
  const ask: Ask = {
    title: 'Discard unsaved changes?',
    step: 'Discard',
    tone: 'danger'
  };
  return html`<sl-ask
    .ask=${ask}
    @cancel=${keep}
    @confirm=${discard}
  ></sl-ask>`;
}
