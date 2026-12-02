import type { ProposedItem } from '@/client/state';
import type { AssistantTurnEnd, Spend } from '@/common/types';

// The text under an answer that did not end normally.
export function endNote(ended: AssistantTurnEnd | null) {
  switch (ended) {
    case 'declined':
      return 'Claude declined to answer this.';
    case 'too-long':
      return 'The answer was cut short.';
    case 'too-many-steps':
      return 'Stopped: it took too many steps.';
    default:
      return null;
  }
}

// The cost of the conversation until now. Below one dollar, it is in cents.
export function spendWords(spend: Spend | null) {
  if (spend === null) return null;
  if (spend.dollars === null) return `${spend.calls} requests`;
  const dollars = spend.dollars;
  return dollars < 0.01
    ? 'Under 1 ¢ so far'
    : dollars < 1
      ? `${Math.round(dollars * 100)} ¢ so far`
      : `$${dollars.toFixed(2)} so far`;
}

// The result of an item of the Proposal, under the item. It is null while the
// item waits.
export function stateWords(state: ProposedItem['state']) {
  if (state === 'open') return null;
  if (state === 'applied') return 'Applied';
  if (state === 'withdrawn') return 'Taken back';
  return `Not applied: ${state.refused}`;
}

// The text of a settled, folded box of items: the numbers of applied, refused
// and removed items, as "Changes: 2 applied, 1 not applied".
export function settledWords(items: readonly ProposedItem[]) {
  function count(state: string) {
    return items.filter(
      (p) => (typeof p.state === 'object' ? 'refused' : p.state) === state
    ).length;
  }
  const parts = [
    [count('applied'), 'applied'],
    [count('refused'), 'not applied'],
    [count('withdrawn'), 'taken back']
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`);
  return `Changes: ${said.join(', ')}`;
}

// The words of the Apply button, for the number of ticked items.
export function applyWords(ticked: number, applying: boolean) {
  if (applying) return 'Applying…';
  if (ticked === 0) return 'Apply';
  return ticked === 1 ? 'Apply 1 change' : `Apply ${ticked} changes`;
}

// The text of the bar that applies the Proposal: the reason for a failure, the
// location of the first copy of the dataset, or the number of waiting changes.
// It is null when there is no text.
export function barWords(
  note: { failed: string } | { backup: string } | null,
  waiting: number
) {
  if (note !== null) {
    return 'failed' in note
      ? note.failed
      : `A copy of the dataset was saved first: ${note.backup}`;
  }
  if (waiting === 0) return null;
  return waiting === 1 ? '1 change waits' : `${waiting} changes wait`;
}
