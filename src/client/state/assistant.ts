import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import { DEFAULT_CHOICE } from '@/common/assistant-choices';
import type { AssistantChoice } from '@/common/assistant-choices';
import type {
  AssistantTurnEnd,
  ProposalItem,
  ShowOn,
  Spend
} from '@/common/types';

import type { Readable } from './selected';

// One exchange: the question, the answer of the assistant so far, its reads for
// it, its view moves, and its end (null while it runs).
export interface Exchange {
  question: string;
  answer: string;
  reading: string[];
  shown: string[];
  ended: AssistantTurnEnd | null;
  // The reason for a failure, if any.
  failed: string | null;
}

// An item of the Proposal as the tab shows it. It has its tick for the apply,
// and its state: waiting, applied, refused with its reason, or withdrawn by the
// assistant. It also has the position of the exchange that proposed it.
export interface ProposedItem extends ProposalItem {
  exchange: number;
  ticked: boolean;
  state: 'open' | 'applied' | 'withdrawn' | { refused: string };
}

// The conversation with the assistant in this window. Only this window and the
// memory of the app keep it. It goes with a new conversation or with the
// window.
export interface Assistant {
  exchanges: Readable<Exchange[]>;
  // True while the assistant answers a question.
  busy: Readable<boolean>;
  // The spend of the conversation. It is null before the first question.
  spend: Readable<Spend | null>;
  // Its proposed items, in order.
  proposal: Readable<ProposedItem[]>;
  // True while the app applies the ticked items.
  applying: Readable<boolean>;
  // The reason that the whole apply failed, or the path of the copy of the
  // dataset before a large Proposal. It is null for neither.
  applyNote: Readable<{ failed: string } | { backup: string } | null>;
  // Asks a question with the person on screen and all people on the chart. It
  // uses the chosen model and answer style (by default Haiku, short).
  ask: (
    text: string,
    seen: { personId: number | null; onChart: number[] },
    choice?: AssistantChoice
  ) => Promise<void>;
  // Sets or clears the tick of an item for the apply.
  tick: (id: number, ticked: boolean) => void;
  // Applies the ticked items that still wait. Each refused item gives its
  // reason.
  apply: () => Promise<void>;
  // Stops the answer to the current question.
  stop: () => void;
  // Forgets the conversation and starts a new one.
  restart: () => Promise<void>;
}

export function openAssistant(
  api: DatasetApi,
  {
    applied: shown = () => undefined,
    show = () => undefined
  }: {
    // Runs after an apply of a Proposal changed something, to show the new
    // tree.
    applied?: () => void;
    // Moves the view to the target of the assistant.
    show?: (on: ShowOn) => void;
  } = {}
): Assistant {
  const exchanges = signal<Exchange[]>([]);
  const busy = signal(false);
  const spend = signal<Spend | null>(null);
  const proposal = signal<ProposedItem[]>([]);
  const applying = signal(false);
  const applyNote = signal<{ failed: string } | { backup: string } | null>(
    null
  );
  let conversation: string | null = null;
  let abort: AbortController | null = null;

  // The current exchange, after `change`.
  function update(change: (e: Exchange) => Exchange) {
    const all = exchanges.get();
    const last = all.at(-1);
    if (last !== undefined) exchanges.set([...all.slice(0, -1), change(last)]);
  }

  function changeItem(id: number, change: (p: ProposedItem) => ProposedItem) {
    proposal.set(proposal.get().map((p) => (p.id === id ? change(p) : p)));
  }

  async function apply() {
    const ticked = proposal
      .get()
      .filter((p) => p.ticked && p.state === 'open')
      .map((p) => p.id);
    if (conversation === null || ticked.length === 0) return;
    if (busy.get() || applying.get()) return;
    applying.set(true);
    applyNote.set(null);
    try {
      const applied = await api.applyProposal({ conversation, items: ticked });
      for (const { id, refused } of applied.outcomes) {
        changeItem(id, (p) => ({
          ...p,
          ticked: false,
          state: refused === null ? 'applied' : { refused }
        }));
      }
      if (applied.backup !== null) applyNote.set({ backup: applied.backup });
      if (applied.outcomes.some((o) => o.refused === null)) shown();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      applyNote.set({ failed: err.message });
    } finally {
      applying.set(false);
    }
  }

  async function ask(
    text: string,
    seen: { personId: number | null; onChart: number[] },
    choice: AssistantChoice = DEFAULT_CHOICE
  ) {
    if (busy.get() || applying.get()) return;
    busy.set(true);
    abort = new AbortController();
    exchanges.set([
      ...exchanges.get(),
      {
        question: text,
        answer: '',
        reading: [],
        shown: [],
        ended: null,
        failed: null
      }
    ]);
    try {
      const events = api.ask(
        { conversation, text, ...seen, ...choice },
        abort.signal
      );
      for await (const event of events) {
        switch (event.type) {
          case 'conversation':
            conversation = event.id;
            break;
          case 'text':
            update((e) => ({ ...e, answer: e.answer + event.text }));
            break;
          case 'reading':
            update((e) => ({ ...e, reading: [...e.reading, event.label] }));
            break;
          case 'proposed':
            proposal.set([
              ...proposal.get(),
              {
                ...event.item,
                exchange: exchanges.get().length - 1,
                ticked: true,
                state: 'open'
              }
            ]);
            break;
          case 'shown':
            update((e) => ({ ...e, shown: [...e.shown, event.label] }));
            show(event.on);
            break;
          case 'withdrawn':
            changeItem(event.id, (p) => ({
              ...p,
              ticked: false,
              state: 'withdrawn'
            }));
            break;
          case 'done':
            spend.set(event.spend);
            update((e) => ({ ...e, ended: event.ended }));
            break;
          case 'error':
            update((e) => ({ ...e, failed: event.message }));
            break;
        }
      }
    } catch (err) {
      const stopped = abort.signal.aborted;
      if (!stopped && !(err instanceof ApiError)) throw err;
      update((e) => ({
        ...e,
        failed: stopped ? 'Stopped.' : (err as ApiError).message
      }));
    } finally {
      busy.set(false);
      abort = null;
    }
  }

  return {
    exchanges,
    busy,
    spend,
    proposal,
    applying,
    applyNote,
    ask,
    tick(id, ticked) {
      changeItem(id, (p) => (p.state === 'open' ? { ...p, ticked } : p));
    },
    apply,
    stop() {
      abort?.abort();
    },
    async restart() {
      abort?.abort();
      const id = conversation;
      conversation = null;
      exchanges.set([]);
      spend.set(null);
      proposal.set([]);
      applyNote.set(null);
      if (id === null) return;
      await api.forgetConversation({ id }).catch(() => undefined);
    }
  };
}
