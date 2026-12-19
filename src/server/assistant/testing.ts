// Test support: the test writes the answers of Claude, so the turns of the
// assistant run with no outgoing request.

import type Anthropic from '@anthropic-ai/sdk';

import { trusted } from '@/shared/trusted';

import type { Model, ModelAnswer, ModelRequest } from './model';

// The tests read only the counts.
const USAGE = trusted<Anthropic.Beta.BetaUsage>(
  JSON.parse('{"input_tokens":1000,"output_tokens":100}')
);

export function answer(
  content: unknown[],
  stopReason: ModelAnswer['stopReason']
): ModelAnswer {
  return {
    content: trusted<Anthropic.Beta.BetaContentBlock[]>(content),
    stopReason,
    usage: USAGE,
    model: 'claude-opus-5-5'
  };
}

export function call(id: string, name: string, input: Record<string, unknown>) {
  return { type: 'tool_use', id, name, input };
}

// It keeps each request as it was at that time.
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
