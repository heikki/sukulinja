import type { AssistantChoice } from '@/shared/assistant-choices';

import type { On } from './reminders';

// The source of the Anthropic credentials of the assistant. 'saved' is a key in
// the credential store of the system. 'environment' is the environment. Null
// means no source yet.
export interface AssistantKeyStatus {
  source: 'saved' | 'environment' | null;
}

// `dollars` is null when the app does not know the price of the model.
export interface Spend {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  dollars: number | null;
}

// The reason why a turn of the assistant ended. 'too-long' means that the
// answer reached the length limit. 'too-many-steps' means that the turn asked
// for more steps than the limit.
export type AssistantTurnEnd =
  'answered' | 'declined' | 'too-long' | 'too-many-steps';

export type AssistantEvent =
  | { type: 'conversation'; id: string }
  | { type: 'text'; text: string }
  | { type: 'reading'; label: string }
  | { type: 'proposed'; item: ProposalItem }
  | { type: 'withdrawn'; id: number }
  | { type: 'shown'; on: ShowOn; label: string }
  | { type: 'done'; spend: Spend; ended: AssistantTurnEnd }
  | { type: 'error'; message: string };

export type ShowOn = Extract<On, { kind: 'person' | 'citation' }>;

// One change that the assistant proposes. The person ticks it and applies it.
// `label` tells the change in words, and `reason` tells why. One item can also
// be a batch of changes. The id is the position of the item in the Proposal of
// the conversation, from 1.
export interface ProposalItem {
  id: number;
  label: string;
  reason: string;
  // A single change has no examples.
  examples: string[];
  // The parts of a single change, one on each line under the label.
  lines?: string[];
  // True when the item changes nothing. The person cannot tick it.
  changesNothing?: true;
  opens?: { slug: string; name: string };
}

// Each outcome is done, or refused with a reason. `backup` is the copy of the
// dataset that the app makes first for a large Proposal.
export interface Applied {
  outcomes: Array<{ id: number; refused: string | null }>;
  backup: string | null;
}

// `conversation` is the id of the conversation, or null for a new one.
// `personId` is the person on screen, or null. `onChart` lists everyone that
// the chart draws. The answer uses the choices in Settings.
export interface AssistantQuestion extends AssistantChoice {
  conversation: string | null;
  text: string;
  personId: number | null;
  onChart: number[];
}
