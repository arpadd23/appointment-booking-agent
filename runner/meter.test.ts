import { describe, expect, it } from "vitest";
import { createMeter } from "./meter";

const million = 1_000_000;
const usage = (overrides: Partial<Record<"inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWrite5mTokens" | "cacheWrite1hTokens", number>>) => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
  ...overrides,
});

describe("The meter", () => {
  it("starts at zero dollars", () => {
    expect(createMeter().totalUsd()).toBe(0);
  });

  it("turns reported usage into dollars and keeps totals per role and per model", () => {
    const meter = createMeter();

    meter.record({ role: "agent", model: "claude-opus-5-5", usage: usage({ outputTokens: million }) });
    meter.record({ role: "agent", model: "claude-opus-5-5", usage: usage({ cacheReadTokens: million }) });
    // 100 000 tokens: still on the short-prompt card.
    meter.record({ role: "customer", model: "claude-haiku-5-5", usage: usage({ inputTokens: 100_000 }) });
    meter.record({ role: "judge", model: "claude-opus-5-5", usage: usage({ cacheWrite5mTokens: million }) });

    const totals = meter.totals();
    expect(meter.totalUsd()).toBeCloseTo(20 + 0.2 + 0.01 + 5, 10);
    expect(totals.byRole.agent).toEqual({
      calls: 2,
      inputTokens: 0,
      outputTokens: million,
      cacheReadTokens: million,
      cacheWriteTokens: 0,
      usd: expect.closeTo(20.2, 10),
    });
    expect(totals.byRole.customer.usd).toBeCloseTo(0.01, 10);
    expect(totals.byRole.judge).toMatchObject({ calls: 1, cacheWriteTokens: million, usd: 5 });
    expect(Object.keys(totals.byModel)).toEqual(["claude-opus-5-5", "claude-haiku-5-5"]);
    expect(totals.byModel["claude-opus-5-5"]?.usd).toBeCloseTo(25.2, 10);
  });

  it("counts both cache write lifetimes as cache writes", () => {
    const meter = createMeter();

    meter.record({ role: "agent", model: "claude-sonnet-5-5", usage: usage({ cacheWrite5mTokens: 10, cacheWrite1hTokens: 5 }) });

    expect(meter.totals().byRole.agent.cacheWriteTokens).toBe(15);
  });

  it("names a model it priced at the highest rates because the price table does not know it", () => {
    const meter = createMeter();

    meter.record({ role: "judge", model: "claude-future-1", usage: usage({ outputTokens: 1 }) });

    expect(meter.totals().pricedAtHighestRates).toEqual(["claude-future-1"]);
  });

  it("counts replies that a fallback model served, per role", () => {
    const meter = createMeter();

    meter.record({ role: "agent", model: "claude-opus-5", usage: usage({ outputTokens: 1 }), servedByFallback: true });
    meter.record({ role: "agent", model: "claude-opus-5-5", usage: usage({ outputTokens: 1 }) });

    expect(meter.totals().fallbackServed).toEqual({ agent: 1, customer: 0, judge: 0 });
  });
});
