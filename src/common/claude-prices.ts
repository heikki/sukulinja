// The price in dollars for one million input tokens and output tokens, by
// Claude model. These are the first-party API rates of November 2026. The
// server calculates the cost of a request with them. Settings shows the price
// of the assistant model.

export const PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-fable-5-1': { input: 10, output: 50 }
};

// The price in words: "$2 / $10 per million tokens in / out". A price under one
// dollar shows cents ("$0.10"). The result is null for a model without a price.
export function priceWords(model: string) {
  const price = PRICES[model];
  if (price === undefined) return null;
  return `${dollars(price.input)} / ${dollars(price.output)} per million tokens in / out`;
}

function dollars(n: number) {
  return `$${n < 1 ? n.toFixed(2) : n}`;
}
