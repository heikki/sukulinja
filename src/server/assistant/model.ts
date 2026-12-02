// The requests of the assistant to Claude, behind a port. So a test can run the
// loop (run.ts) with a scripted model.

import type Anthropic from '@anthropic-ai/sdk';

import type { ClaudeModel } from '@/common/assistant-choices';

import { connect, openRouterModel } from '../claude/client';

// The models that have a fallback for a declined request on the Claude API.
// Haiku has no server-side fallback.
const FALLS_BACK = new Set<ClaudeModel>([
  'claude-opus-5-5',
  'claude-sonnet-5-5'
]);

export interface ModelRequest {
  model: ClaudeModel;
  system: string;
  tools: Anthropic.Beta.BetaTool[];
  messages: Anthropic.Beta.BetaMessageParam[];
}

// One answer: its blocks, the reason that it stopped, and its cost. The next
// request sends the blocks back unchanged, also the thinking blocks.
export interface ModelAnswer {
  content: Anthropic.Beta.BetaContentBlock[];
  stopReason: Anthropic.Beta.BetaStopReason | null;
  usage: Anthropic.Beta.BetaUsage;
  model: string;
}

// Asks one time, and streams each piece of text when it comes.
export type Model = (
  request: ModelRequest,
  onText: (text: string) => void,
  signal: AbortSignal
) => Promise<ModelAnswer>;

// Claude with the given key or the credentials of the environment. It uses the
// requested model, adaptive thinking at medium effort, and streaming. On the
// Claude API, a declined request to Opus or Sonnet falls back to a model that
// the API picks. OpenRouter has no such fallback.
export function claude(apiKey: string | null): Model {
  const { client, openRouter } = connect(apiKey);
  return async (request, onText, signal) => {
    const fallback = !openRouter && FALLS_BACK.has(request.model);
    const stream = client.beta.messages.stream(
      {
        model: openRouter ? openRouterModel(request.model) : request.model,
        max_tokens: 32000,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        system: request.system,
        tools: request.tools,
        messages: request.messages,
        ...(fallback
          ? {
              betas: ['server-side-fallback-2026-07-01'],
              fallbacks: 'default' as const
            }
          : {})
      },
      { signal }
    );
    stream.on('text', onText);
    const message = await stream.finalMessage();
    return {
      content: message.content,
      stopReason: message.stop_reason,
      usage: message.usage,
      model: message.model
    };
  };
}
