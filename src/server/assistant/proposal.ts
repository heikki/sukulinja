// The Proposal of a conversation: the proposed changes of the assistant, in
// order. Each is a dataset operation of the app with its request and reason
// (ADR-0025), or a batch of them as one item (ADR-0028). A proposal writes
// nothing. An apply runs the ticked items one by one through `run`, the
// handlers of the app. A refused item (the dataset changed, or a rule refuses)
// or a failed item gets a report, and the others continue.

import { OPERATIONS } from '@/common/operations';
import type { OperationName } from '@/common/operations';
import type { Applied, ProposalItem } from '@/common/types';

import { Refusal } from '../operations';
import type { Asked, LaterStep } from './operations/operation';

// An apply of more changes than this first makes a copy of the dataset.
export const LARGE = 10;

// The number of changes of a batch that its item names as examples.
const EXAMPLES = 3;

// One change of an item: an operation on its input from its own `read`, then
// the steps that need its answer. With `onItem`, the `personId` of the input is
// the person that the item added. The app puts it in during the apply.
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
  // The person that the item added, after the apply.
  person: number | null;
}

// Runs one operation of the app on its input, as its route does, and gives its
// answer.
export type RunOperation = (
  operation: OperationName,
  input: unknown
) => Promise<unknown>;

// Reads the request as the route of the operation does, or gives the reason for
// a refusal. A request on the person of an earlier item uses the number of that
// item in place of the person.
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

// Runs the steps after a part, each on the answer of the part. The result is
// the reason for each failed step.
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

// The outcome of an apply of an item. It is null when all of it went. When its
// only part failed, it is the reason. Else it is the count of failed changes
// and the reason for the first failure.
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
  // The outcomes of items since the last report to the assistant. The assistant
  // gets them with the next question.
  let untold: string[] = [];

  function open(id: number) {
    const found = items.find((p) => p.item.id === id);
    return found?.done === null ? found : null;
  }

  // Adds the changes as one item with the label `label`. A batch names a few of
  // them as examples. The result is the item, or the reason for a refusal.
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

  // The reason that a change cannot be on the person of item `id`. The item
  // does not exist, was withdrawn, or adds no person. The result is null when
  // the change is possible.
  function refusedOnItem(id: number | undefined) {
    if (id === undefined) return null;
    const on = items.find((p) => p.item.id === id);
    if (on === undefined) return `No item #${id} in the Proposal.`;
    if (on.done === 'withdrawn') return `Item #${id} was taken back.`;
    return on.parts.length === 1 && on.parts[0]!.addsPerson
      ? null
      : `Item #${id} adds no person.`;
  }

  // The input of the part, with the person of its item put in.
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

  // Runs the part and gives its answer, or the reason for a failure.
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

  // Runs the parts of the item in order, with the steps of each part after it.
  // A failed step leaves its part done. The result tells the added person, if
  // any.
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
    // Adds the item, with its request read as the route of the operation does.
    // The result is the item, or the reason for a refusal.
    propose(asked: Asked, reason: string) {
      return proposeAll([asked], asked.label, reason);
    },

    proposeAll,

    // Removes an unapplied item. The result is true when such an item existed.
    withdraw(id: number) {
      const found = open(id);
      if (found === null) return false;
      found.done = 'withdrawn';
      return true;
    },

    // True when the apply of these items first makes a copy of the dataset,
    // because they make more than LARGE changes.
    isLarge(ids: number[]) {
      const changes = ids
        .flatMap((id) => open(id)?.parts ?? [])
        .reduce((n, part) => n + 1 + part.then.length, 0);
      return changes > LARGE;
    },

    // Runs the open items among `ids`, in the order of the Proposal. When one
    // change of an item went, the item is applied. Its other changes give the
    // reasons for their failures.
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

    // The outcomes of items since the last call, one time. The result is null
    // when there are none.
    news() {
      if (untold.length === 0) return null;
      const told = `The user applied items of the Proposal: ${untold.join('; ')}.`;
      untold = [];
      return told;
    }
  };
}

export type Proposal = ReturnType<typeof openProposal>;
