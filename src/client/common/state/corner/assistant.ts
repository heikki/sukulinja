import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import { DEFAULT_CHOICE } from '@/shared/assistant-choices';
import type { AssistantChoice } from '@/shared/assistant-choices';
import type {
  AssistantTurnEnd,
  ProposalItem,
  ShowOn,
  Spend
} from '@/shared/types';

export interface Exchange {
  question: string;
  answer: string;
  reading: string[];
  shown: string[];
  ended: AssistantTurnEnd | null;
  failed: string | null;
}

// It has its tick for the apply, and its state: waiting, applied, refused with
// its reason, withdrawn by the assistant, or empty when it changes nothing. It also has the position of the
// exchange that proposed it.
export interface ProposedItem extends ProposalItem {
  exchange: number;
  ticked: boolean;
  state: 'open' | 'applied' | 'withdrawn' | 'empty' | { refused: string };
}

// Only this window and the memory of the app keep it. It goes with a new
// conversation or with the window.
export interface Assistant {
  exchanges: Readable<Exchange[]>;
  busy: Readable<boolean>;
  // It is null before the first question.
  spend: Readable<Spend | null>;
  proposal: Readable<ProposedItem[]>;
  applying: Readable<boolean>;
  applyNote: Readable<{ failed: string } | { backup: string } | null>;
  // It uses the chosen model and answer style (by default Haiku, short).
  ask: (
    text: string,
    seen: { personId: number | null; onChart: number[] },
    choice?: AssistantChoice
  ) => Promise<void>;
  tick: (id: number, ticked: boolean) => void;
  // Each refused item gives its reason.
  apply: () => Promise<void>;
  stop: () => void;
  restart: () => Promise<void>;
}

export function openAssistant(
  api: DatasetApi,
  { show = () => undefined }: { show?: (on: ShowOn) => void } = {}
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
                ticked: event.item.changesNothing !== true,
                state: event.item.changesNothing === true ? 'empty' : 'open'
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
        failed: err instanceof ApiError && !stopped ? err.message : 'Stopped.'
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
