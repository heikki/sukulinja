// Test support: the test writes the answers of Claude, so the turns of the
// assistant run with no outgoing request.

import type Anthropic from '@anthropic-ai/sdk';

import type { Model, ModelAnswer, ModelRequest } from './model';

// The tests read only the counts.
const USAGE = JSON.parse(
  '{"input_tokens":1000,"output_tokens":100}'
) as Anthropic.Beta.BetaUsage;

export function answer(
  content: unknown[],
  stopReason: ModelAnswer['stopReason']
): ModelAnswer {
  return {
    content: content as Anthropic.Beta.BetaContentBlock[],
    stopReason,
    usage: USAGE,
    model: 'claude-opus-5-5'
  };
}

// A tool call in an answer.
export function call(id: string, name: string, input: Record<string, unknown>) {
  return { type: 'tool_use', id, name, input };
}

// Gives the answers in turn and streams the text of each. It keeps each request
// as it was at that time.
export function scripted(answers: ModelAnswer[]) {
  const asked: ModelRequest[] = [];
  async function model(...[request, onText]: Parameters<Model>) {
    asked.push(structuredClone(request));
    const next = answers.shift();
    if (next === undefined) throw new Error('the script has no more answers');
    for (const b of next.content) if (b.type === 'text') onText(b.text);
    return await Promise.resolve(next);
  }
  return { model, asked };
}
