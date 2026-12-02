// A conversation's Proposal: the changes the assistant proposed, in order,
// each one of the app's own dataset operations with the request it takes
// and the reason given (ADR-0025), or a batch of them proposed as one item
// (ADR-0028). Nothing is written when one is proposed. Applying runs the
// ticked ones, one by one, through `run`, the app's handlers; one refused
// (the dataset changed, a rule says no) or failing is told, and the rest
// go on.

import { OPERATIONS } from '@/common/operations';
import type { OperationName } from '@/common/operations';
import type { Applied, ProposalItem } from '@/common/types';

import { Refusal } from '../operations';
import type { Asked, LaterStep } from './operations/operation';

// Applying more changes than this at once copies the dataset first.
export const LARGE = 10;

// How many of a batch's changes its item names as examples.
const EXAMPLES = 3;

// One change of an item: an operation on its input, as its own `read`
// gave it, then any steps needing its answer. With `onItem`, the input's
// `personId` is the person that item added, put in when it's applied.
interface Part {
  operation: OperationName;
  input: Record<string, unknown>;
  then: LaterStep[];
  onItem: number | null;
  addsPerson: boolean;
}

interface Proposed {
  item: ProposalItem;
  parts: Part[];
  done: 'applied' | 'withdrawn' | null;
  // The person the item added, once it's applied.
  person: number | null;
}

// Runs one of the app's operations on its input, as its route would: what
// it answers.
export type RunOperation = (
  operation: OperationName,
  input: unknown
) => Promise<unknown>;

// The request read as the operation's route reads one, or why it can't be.
// A request on the person of an earlier item is read with that item's
// number in their place.
function partOf(asked: Asked): Part | { rejected: string } {
  const op = OPERATIONS[asked.operation];
  const onItem = asked.onItem ?? null;
  const body =
    onItem === null ? asked.body : { ...asked.body, personId: onItem };
  const input: unknown = op.read(body);
  if (input === null || op.answer !== 'json') {
    return { rejected: `The app's ${asked.operation} expects ${op.expects}.` };
  }
  return {
    operation: asked.operation,
    input: input as Record<string, unknown>,
    then: asked.then ?? [],
    onItem,
    addsPerson: asked.addsPerson === true
  };
}

function refusalWords(e: unknown) {
  return e instanceof Refusal
    ? e.message
    : `The app failed: ${e instanceof Error ? e.message : String(e)}`;
}

// The steps after a part, each on what the part answered: why each one
// that failed didn't go.
async function runSteps(part: Part, answer: unknown, run: RunOperation) {
  const failed: string[] = [];
  for (const step of part.then) {
    const op = OPERATIONS[step.operation];
    const input: unknown = op.read(step.bodyAfter(answer));
    try {
      if (input === null) {
        throw new Refusal(400, `The app's ${step.operation} couldn't follow.`);
      }
      // eslint-disable-next-line no-await-in-loop -- in order, each on the dataset the one before left
      await run(step.operation, input);
    } catch (e) {
      failed.push(refusalWords(e));
    }
  }
  return failed;
}

// What applying an item said: null when all of it went. When its only
// part failed, why; else how many of its changes didn't go, and why the
// first didn't.
function outcomeOf(
  failed: { words: string[]; changes: number },
  total: number,
  alone: boolean
) {
  if (failed.words.length === 0) return null;
  if (alone) return failed.words[0]!;
  return `${failed.changes} of ${total} not applied: ${failed.words[0]!}`;
}

export function openProposal() {
  const items: Proposed[] = [];
  // What became of items since the assistant was last told, for it to know
  // on the next question.
  let untold: string[] = [];

  function open(id: number) {
    const found = items.find((p) => p.item.id === id);
    return found?.done === null ? found : null;
  }

  // Adds the changes as one item, labelled `label`, with a few of them
  // named for a batch: the item, or why one can't be proposed.
  function proposeAll(
    asks: Asked[],
    label: string,
    reason: string
  ): ProposalItem | { rejected: string } {
    const parts: Part[] = [];
    for (const asked of asks) {
      const refused = refusedOnItem(asked.onItem);
      if (refused !== null) return { rejected: refused };
      const part = partOf(asked);
      if ('rejected' in part) return part;
      parts.push(part);
    }
    const examples =
      asks.length === 1 ? [] : asks.slice(0, EXAMPLES).map((a) => a.label);
    const opens = asks.length === 1 ? asks[0]!.opens : undefined;
    const item: ProposalItem = {
      id: items.length + 1,
      label,
      reason,
      examples,
      ...(opens === undefined ? {} : { opens })
    };
    items.push({ item, parts, done: null, person: null });
    return item;
  }

  // Why a change can't be on the person of item `id`: there's no such
  // item, it was taken back, or it adds no one. Null when it can.
  function refusedOnItem(id: number | undefined) {
    if (id === undefined) return null;
    const on = items.find((p) => p.item.id === id);
    if (on === undefined) return `No item #${id} in the Proposal.`;
    if (on.done === 'withdrawn') return `Item #${id} was taken back.`;
    return on.parts.length === 1 && on.parts[0]!.addsPerson
      ? null
      : `Item #${id} adds no person.`;
  }

  // The part's input, with the person of the item it's on put in.
  function inputOf(part: Part) {
    if (part.onItem === null) return part.input;
    const on = items.find((p) => p.item.id === part.onItem);
    if (on?.done === 'withdrawn') {
      throw new Refusal(409, `Item #${part.onItem} was taken back.`);
    }
    if (on?.person === null || on?.person === undefined) {
      throw new Refusal(
        409,
        `Item #${part.onItem} must be applied first: its person isn't added yet.`
      );
    }
    return { ...part.input, personId: on.person };
  }

  // Runs the part: what it answered, or why it didn't go.
  async function tryPart(
    part: Part,
    run: RunOperation
  ): Promise<{ answer: unknown } | { refused: string }> {
    try {
      return { answer: await run(part.operation, inputOf(part)) };
    } catch (e) {
      return { refused: refusalWords(e) };
    }
  }

  // Runs the item's parts in order, each part's steps after it. A step
  // that fails leaves its part done. Says the person it added, if any.
  async function applyItem(p: Proposed, run: RunOperation) {
    const failed = { words: [] as string[], changes: 0 };
    let total = 0;
    let went = 0;
    let person: number | null = null;
    for (const part of p.parts) {
      total += 1 + part.then.length;
      // eslint-disable-next-line no-await-in-loop -- in order, each on the dataset the one before left
      const tried = await tryPart(part, run);
      if ('refused' in tried) {
        failed.words.push(tried.refused);
        failed.changes += 1 + part.then.length;
        continue;
      }
      went += 1;
      if (part.addsPerson && typeof tried.answer === 'number') {
        person = tried.answer;
      }
      // eslint-disable-next-line no-await-in-loop -- in order, each on the dataset the one before left
      const stepsFailed = await runSteps(part, tried.answer, run);
      failed.words.push(...stepsFailed);
      failed.changes += stepsFailed.length;
    }
    const alone = p.parts.length === 1 && went === 0;
    const refused = outcomeOf(failed, total, alone);
    untold.push(
      refused === null
        ? `#${p.item.id} applied`
        : `#${p.item.id} refused by the app: ${refused}`
    );
    return {
      outcome: { id: p.item.id, refused },
      someWent: went > 0,
      person
    };
  }

  return {
    // Adds the item, its request read as the operation's route reads one:
    // the item, or why it can't be proposed.
    propose(asked: Asked, reason: string) {
      return proposeAll([asked], asked.label, reason);
    },

    // Adds the changes as one item, as `propose` does each.
    proposeAll,

    // Takes an item not yet applied out; whether there was one.
    withdraw(id: number) {
      const found = open(id);
      if (found === null) return false;
      found.done = 'withdrawn';
      return true;
    },

    // Whether applying these takes a copy of the dataset first: they make
    // more than LARGE changes.
    isLarge(ids: number[]) {
      const changes = ids
        .flatMap((id) => open(id)?.parts ?? [])
        .reduce((n, part) => n + 1 + part.then.length, 0);
      return changes > LARGE;
    },

    // Runs the open items among `ids`, in the Proposal's order. An item of
    // which any change went is applied; the rest of its changes say why
    // they didn't.
    async apply(
      ids: number[],
      run: RunOperation
    ): Promise<Applied['outcomes']> {
      const wanted = new Set(ids);
      const outcomes: Applied['outcomes'] = [...wanted]
        .filter((id) => open(id) === null)
        .map((id) => ({ id, refused: 'Not in the Proposal.' }));
      for (const p of items) {
        if (!wanted.has(p.item.id) || p.done !== null) continue;
        // eslint-disable-next-line no-await-in-loop -- in order, each on the dataset the one before left
        const { outcome, someWent, person } = await applyItem(p, run);
        if (someWent) p.done = 'applied';
        p.person = person;
        outcomes.push(outcome);
      }
      return outcomes.sort((a, b) => a.id - b.id);
    },

    // What became of items since last asked, once; null for nothing.
    news() {
      if (untold.length === 0) return null;
      const told = `The user applied items of the Proposal: ${untold.join('; ')}.`;
      untold = [];
      return told;
    }
  };
}

export type Proposal = ReturnType<typeof openProposal>;
