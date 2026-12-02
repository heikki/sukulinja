// The operations of the assistant (common/operations/assistant). A question in
// a conversation streams its answer. A Proposal is applied through the
// operations of the app. A conversation can be forgotten.

import type { ASSISTANT_OPERATIONS } from '@/common/operations/assistant';
import type { AssistantEvent, AssistantQuestion } from '@/common/types';

import { madeVia } from '../changes/via';
import type { KeyStore } from '../claude/key';
import { keyStatus } from '../claude/key-operations';
import type { DatasetServices } from '../datasets/services';
import { Refusal } from '../operations';
import type { Handlers } from '../operations';
import { openConversations } from './conversations';
import type { Conversation } from './conversations';
import type { Model } from './model';
import type { RunOperation } from './proposal';
import { runTurn } from './run';
import { openTreeView } from './tree-view';
import type { OtherDatasets } from './tree-view';

export interface AssistantDeps {
  keyStore: KeyStore;
  // Claude with the kept key, or with null for the credentials of the
  // environment.
  model: (apiKey: string | null) => Model;
  // The other datasets of the install, which the assistant can read. By
  // default, there are none.
  others?: OtherDatasets;
}

export const NO_KEY =
  'The assistant needs an Anthropic API key. Add one in Settings.';

// Streams the values of `run` until it ends. It runs to its end, whether
// someone reads or not.
function told<T>(run: (tell: (value: T) => void) => Promise<void>) {
  return new ReadableStream<T>({
    start(controller) {
      void run((value) => {
        controller.enqueue(value);
      }).finally(() => {
        controller.close();
      });
    }
  });
}

// `run` runs one operation of the dataset, as its route does. The app applies a
// Proposal through it.
export function assistantOperations(
  services: DatasetServices,
  deps: AssistantDeps,
  run: RunOperation
): Handlers<typeof ASSISTANT_OPERATIONS> {
  const conversations = openConversations();

  // Runs the turn and streams it. The caller holds the conversation during the
  // turn.
  async function turn(
    conversation: Conversation,
    asked: AssistantQuestion,
    signal: AbortSignal,
    tell: (event: AssistantEvent) => void
  ) {
    if ((await keyStatus(deps.keyStore)).source === null) {
      throw new Error(NO_KEY);
    }
    const model = deps.model(await deps.keyStore.get());
    const spend = await runTurn({
      model,
      choice: { model: asked.model, style: asked.style, living: asked.living },
      view: openTreeView(
        services,
        {
          personId: asked.personId,
          onChart: asked.onChart,
          living: asked.living
        },
        undefined,
        deps.others
      ),
      messages: conversation.messages,
      proposal: conversation.proposal,
      text: asked.text,
      spend: conversation.spend,
      signal,
      tell
    });
    conversations.spent(conversation.id, spend);
  }

  return {
    // Gives the id of the conversation first, then the turn as it runs. An
    // error ends it, and the stream gives the error.
    ask(asked, signal) {
      const conversation = conversations.take(asked.conversation);
      if (conversation === null) {
        throw new Refusal(409, 'Wait for the answer before asking again.');
      }
      return told<AssistantEvent>(async (tell) => {
        tell({ type: 'conversation', id: conversation.id });
        try {
          await turn(conversation, asked, signal, tell);
        } catch (e) {
          tell({
            type: 'error',
            message: e instanceof Error ? e.message : "Claude couldn't answer."
          });
        } finally {
          conversations.release(conversation.id);
        }
      });
    },

    // Applies the ticked items, each made via the assistant. For a large
    // Proposal, the app first makes a copy of the dataset.
    async applyProposal({ conversation: id, items }) {
      const conversation = conversations.takeKept(id);
      if (conversation === null) {
        throw new Refusal(
          409,
          'This conversation is answering, or was forgotten.'
        );
      }
      try {
        const { proposal } = conversation;
        const backup = proposal.isLarge(items) ? services.backUp() : null;
        const outcomes = await madeVia(
          'assistant',
          async () => await proposal.apply(items, run)
        );
        return { outcomes, backup };
      } finally {
        conversations.release(id);
      }
    },

    forgetConversation({ id }) {
      conversations.forget(id);
    }
  };
}
