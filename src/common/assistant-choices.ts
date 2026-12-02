// The choices for the assistant in Settings: the Claude model, the length of
// the answers, and whether people that can be alive go to the model. Each
// question carries all three choices.

export const CLAUDE_MODELS = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5' }
] as const;

export type ClaudeModel = (typeof CLAUDE_MODELS)[number]['id'];

export const DEFAULT_MODEL: ClaudeModel = 'claude-haiku-5-5';

export const ANSWER_STYLES = [
  { id: 'terse', label: 'Terse' },
  { id: 'normal', label: 'Normal' },
  { id: 'thorough', label: 'Thorough' }
] as const;

export type AnswerStyle = (typeof ANSWER_STYLES)[number]['id'];

export const DEFAULT_STYLE: AnswerStyle = 'terse';

export interface AssistantChoice {
  model: ClaudeModel;
  style: AnswerStyle;
  living: boolean;
}

export const DEFAULT_CHOICE: AssistantChoice = {
  model: DEFAULT_MODEL,
  style: DEFAULT_STYLE,
  living: false
};

export function isClaudeModel(value: unknown): value is ClaudeModel {
  return CLAUDE_MODELS.some((m) => m.id === value);
}

export function isAnswerStyle(value: unknown): value is AnswerStyle {
  return ANSWER_STYLES.some((s) => s.id === value);
}
