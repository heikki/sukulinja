// The Claude client, its credentials, and the cost of a request. The scan
// Reader (vision/) and the assistant both use it.
//
// The credentials come from the given key, else from the environment or an `ant
// auth login` profile. They never come from the repo. When only
// OPENROUTER_API_KEY is set, requests go through the Anthropic-shaped endpoint
// of OpenRouter.

import Anthropic from '@anthropic-ai/sdk';

import { PRICES } from '@/common/claude-prices';
import type { Spend } from '@/common/types';

export type { Spend } from '@/common/types';

export const NO_SPEND: Spend = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  dollars: 0
};

// The tokens of one answer, as the API counts them.
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

// Adds one more call to `model` to `spend`.
export function addSpend(spend: Spend, model: string, usage: Usage): Spend {
  const input =
    usage.input_tokens +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0);
  const price = PRICES[claudeModel(model)];
  return {
    calls: spend.calls + 1,
    inputTokens: spend.inputTokens + input,
    outputTokens: spend.outputTokens + usage.output_tokens,
    dollars:
      price === undefined || spend.dollars === null
        ? null
        : spend.dollars +
          (input * price.input + usage.output_tokens * price.output) / 1e6
  };
}

const OPENROUTER = 'https://openrouter.ai/api';

// The target of requests. This is the Claude API with `apiKey` or with the
// credentials of the environment. It is OpenRouter when the OpenRouter key is
// the only key.
export function connect(apiKey: string | null = null) {
  if (apiKey !== null) {
    return { client: new Anthropic({ apiKey }), openRouter: false };
  }
  const env = process.env;
  const anthropic =
    env.ANTHROPIC_API_KEY !== undefined ||
    env.ANTHROPIC_AUTH_TOKEN !== undefined;
  const openRouterKey = env.OPENROUTER_API_KEY;
  if (anthropic || openRouterKey === undefined) {
    return { client: new Anthropic(), openRouter: false };
  }
  const client = new Anthropic({
    authToken: openRouterKey,
    baseURL: OPENROUTER
  });
  return { client, openRouter: true };
}

// OpenRouter names models "anthropic/claude-sonnet-5.5".
export function openRouterModel(model: string) {
  return `anthropic/${model.replace(/-(?<major>\d+)-(?<minor>\d+)$/, '-$<major>.$<minor>')}`;
}

// The own name of the model, from the name that OpenRouter or the API served.
export function claudeModel(served: string) {
  return served.replace(/^anthropic\//, '').replace(/\./g, '-');
}
