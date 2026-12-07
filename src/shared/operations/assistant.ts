// The operations of the assistant. They ask a question in a conversation and
// stream the answer. They apply the ticked items of a Proposal, and they forget
// a conversation.

import {
  DEFAULT_MODEL,
  DEFAULT_STYLE,
  isAnswerStyle,
  isClaudeModel
} from '@/shared/assistant-choices';
import type {
  Applied,
  AssistantEvent,
  AssistantQuestion
} from '@/shared/types';

import { answers, streams, writes } from './operation';
import { isId, isIdOrNull, isName } from './read';
import type { Fields } from './read';

// The defaults are Haiku, terse, and no people that can be alive. The result is
// null for an unknown model or style.
function choiceOf(body: Fields) {
  const { model = DEFAULT_MODEL, style = DEFAULT_STYLE, living = false } = body;
  return isClaudeModel(model) &&
    isAnswerStyle(style) &&
    typeof living === 'boolean'
    ? { model, style, living }
    : null;
}

// The default for `onChart` is no one. The result is null for other values.
function seenOf(body: Fields) {
  const { personId = null, onChart = [] } = body;
  if (!isIdOrNull(personId)) return null;
  if (!Array.isArray(onChart) || !onChart.every(isId)) return null;
  return { personId, onChart };
}

export const ASSISTANT_OPERATIONS = {
  // The answer streams the events of the turn. The first event gives the id of
  // the conversation.
  ask: streams<AssistantQuestion, AssistantEvent>(
    'Asking the assistant',
    '{ conversation, text, personId, onChart?, model?, style?, living? }',
    (body) => {
      const { text } = body;
      const conversation = body.conversation ?? null;
      const seen = seenOf(body);
      const choice = choiceOf(body);
      if (typeof text !== 'string' || text.trim() === '') return null;
      if (conversation !== null && typeof conversation !== 'string') {
        return null;
      }
      if (seen === null) return null;
      if (choice === null) return null;
      return { conversation, text: text.trim(), ...seen, ...choice };
    }
  ),

  // Applies the items of the Proposal of the conversation, by id, in the order
  // of the Proposal. The operation uses the operations of the app. The answer
  // gives the result of each item.
  applyProposal: writes<{ conversation: string; items: number[] }, Applied>(
    'Applying the Proposal',
    '{ conversation, items: [id] }',
    ({ conversation, items }) =>
      isName(conversation) &&
      Array.isArray(items) &&
      items.length > 0 &&
      items.every(isId)
        ? { conversation, items }
        : null,
    ['tree', 'person', 'photos', 'reminders']
  ),

  forgetConversation: answers<{ id: string }, undefined>(
    'Starting a new conversation',
    '{ id }',
    ({ id }) => (isName(id) ? { id } : null)
  )
};
