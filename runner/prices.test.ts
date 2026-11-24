import { describe, expect, it } from "vitest";
import { costUsd, priceTable } from "./prices";

const million = 1_000_000;
const none = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 };

describe("The price table", () => {
  it("holds the three models of a Run with their per-million rates", () => {
    expect(priceTable["claude-opus-5-5"]).toEqual({ input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8 });
    expect(priceTable["claude-sonnet-5-5"]).toEqual({ input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, cacheWrite1h: 4 });
    expect(priceTable["claude-haiku-5-5"]).toMatchObject({ input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2 });
  });
});

describe("The cost of one response", () => {
  it("prices each kind of token at its own rate", () => {
    const cost = costUsd("claude-opus-5-5", {
      inputTokens: million,
      outputTokens: million,
      cacheReadTokens: million,
      cacheWrite5mTokens: million,
      cacheWrite1hTokens: million,
    });

    expect(cost).toEqual({ usd: 4 + 20 + 0.2 + 5 + 8, pricedAs: "claude-opus-5-5" });
  });

  it("prices a Haiku prompt above 100 000 tokens on the long-prompt rates", () => {
    const short = costUsd("claude-haiku-5-5", { ...none, inputTokens: 100_000, outputTokens: 1_000 });
    const long = costUsd("claude-haiku-5-5", { ...none, inputTokens: 60_000, cacheReadTokens: 40_001, outputTokens: 1_000 });

    expect(short.usd).toBeCloseTo(100_000 * 0.1 / million + 1_000 * 0.5 / million, 12);
    expect(long.usd).toBeCloseTo(60_000 * 0.5 / million + 40_001 * 0.05 / million + 1_000 * 2.5 / million, 12);
  });

  it("prices a fallback target it knows, such as Claude Opus 5", () => {
    expect(costUsd("claude-opus-5", { ...none, outputTokens: million })).toEqual({ usd: 25, pricedAs: "claude-opus-5" });
  });

  it("prices a model it does not know at the highest rates in the table, so a spending cap is never undercounted", () => {
    const cost = costUsd("claude-unknown-9", { ...none, inputTokens: million, outputTokens: million });

    expect(cost.pricedAs).toBe("highest_rates");
    expect(cost.usd).toBe(5 + 25);
  });
});
