// What Claude models cost, in US dollars per million tokens, and the cost of one response.
//
// Figures from the claude-api skill (its model table is "cached: 2026-11-03"; the cache rates
// and the Haiku long-prompt card are from its model-migration guide), entered 2026-11-24.
// Check the live pricing page before quoting a figure to anyone: these are list prices for the
// first-party Claude API, standard speed, no batch discount.

/** Per-million-token rates for one model. Cache writes are priced by their time to live. */
export type Rates = {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite5m: number;
  readonly cacheWrite1h: number;
};

/** A model whose rates change when the prompt (input + cache read + cache write tokens) is longer than a limit. */
type TieredRates = Rates & { readonly longPrompt?: { readonly aboveTokens: number; readonly rates: Rates } };

export const priceTable: Readonly<Record<string, TieredRates>> = {
  // The three models a Run compares.
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, cacheWrite1h: 4 },
  // Cache reads 0.1x input, 5-minute writes 1.25x, 1-hour writes 2x; prompts over 100K tokens use the higher card.
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite5m: 0.125,
    cacheWrite1h: 0.2,
    longPrompt: { aboveTokens: 100_000, rates: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1 } },
  },
  // Models a server-side fallback may route to (cache reads 0.1x, writes 1.25x / 2x of input).
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite5m: 6.25, cacheWrite1h: 10 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite5m: 6.25, cacheWrite1h: 10 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite5m: 2.5, cacheWrite1h: 4 },
};

/** The highest rate of each kind in the table, for a model the table does not know. */
const highestRates: Rates = (() => {
  const all = Object.values(priceTable);
  const most = (pick: (rates: Rates) => number) => Math.max(...all.map(pick));
  return {
    input: most((rates) => rates.input),
    output: most((rates) => rates.output),
    cacheRead: most((rates) => rates.cacheRead),
    cacheWrite5m: most((rates) => rates.cacheWrite5m),
    cacheWrite1h: most((rates) => rates.cacheWrite1h),
  };
})();

/** Token counts of one model attempt, as the API reported them. */
export type TokenUsage = {
  /** Input tokens processed at full price (after the last cache breakpoint). */
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWrite5mTokens: number;
  readonly cacheWrite1hTokens: number;
};

/** The dollar cost of one attempt, and which rates priced it ("highest_rates" for a model not in the table). */
export function costUsd(model: string, usage: TokenUsage): { readonly usd: number; readonly pricedAs: string } {
  const known = priceTable[model];
  const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWrite5mTokens + usage.cacheWrite1hTokens;
  const rates: Rates = known
    ? known.longPrompt && promptTokens > known.longPrompt.aboveTokens
      ? known.longPrompt.rates
      : known
    : highestRates;
  const usd =
    (usage.inputTokens * rates.input +
      usage.outputTokens * rates.output +
      usage.cacheReadTokens * rates.cacheRead +
      usage.cacheWrite5mTokens * rates.cacheWrite5m +
      usage.cacheWrite1hTokens * rates.cacheWrite1h) /
    1_000_000;
  return { usd, pricedAs: known ? model : "highest_rates" };
}
