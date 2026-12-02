// The conversations of the assistant, kept only in memory. They are never
// written to disk. They go when the app closes or when a person forgets a
// conversation. Past a small number, the oldest go first, so the memory does
// not grow without end.

import type Anthropic from '@anthropic-ai/sdk';

import type { Spend } from '@/common/types';

import { NO_SPEND } from '../claude/client';
import { openProposal } from './proposal';
import type { Proposal } from './proposal';

const KEPT = 10;

export interface Conversation {
  id: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  spend: Spend;
  // Its proposed changes, and which of them the app applied.
  proposal: Proposal;
  // True while a turn runs, or while the app applies its Proposal. Only one can
  // run at a time.
  busy: boolean;
}

export function openConversations() {
  const kept = new Map<string, Conversation>();

  // The conversation by id, or a new conversation for null or a forgotten id.
  function find(id: string | null): Conversation {
    const found = id === null ? undefined : kept.get(id);
    if (found !== undefined) {
      kept.delete(found.id);
      kept.set(found.id, found);
      return found;
    }
    const made: Conversation = {
      id: crypto.randomUUID(),
      messages: [],
      spend: NO_SPEND,
      proposal: openProposal(),
      busy: false
    };
    kept.set(made.id, made);
    for (const old of kept.keys()) {
      if (kept.size <= KEPT) break;
      kept.delete(old);
    }
    return made;
  }

  return {
    // The conversation, held for a turn. The result is null while a turn runs
    // in it. A forgotten conversation becomes a new conversation.
    take(id: string | null): Conversation | null {
      const conversation = find(id);
      if (conversation.busy) return null;
      conversation.busy = true;
      return conversation;
    },
    // The kept conversation by id, held while the app applies its Proposal. The
    // result is null when it does not exist or is busy.
    takeKept(id: string): Conversation | null {
      const conversation = kept.get(id);
      if (conversation === undefined || conversation.busy) return null;
      conversation.busy = true;
      return conversation;
    },
    // Adds the spend of a turn.
    spent(id: string, spend: Spend) {
      const conversation = kept.get(id);
      if (conversation !== undefined) conversation.spend = spend;
    },
    // Lets the next turn start.
    release(id: string) {
      const conversation = kept.get(id);
      if (conversation !== undefined) conversation.busy = false;
    },
    forget(id: string) {
      kept.delete(id);
    }
  };
}

export type Conversations = ReturnType<typeof openConversations>;
