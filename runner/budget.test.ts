import { describe, expect, it } from "vitest";
import { createBudget } from "./budget";
import { createMeter } from "./meter";

const spend = (outputTokens: number) => ({
  role: "agent" as const,
  model: "claude-opus-5-5",
  usage: { inputTokens: 0, outputTokens, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 },
});

describe("The spending cap", () => {
  it("refuses a cap that is not a positive number of dollars", () => {
    expect(() => createBudget(0, createMeter())).toThrow(/positive/);
    expect(() => createBudget(Number.NaN, createMeter())).toThrow(/positive/);
  });

  it("allows a new play while the meter is below the cap, and none once it has reached it", () => {
    const meter = createMeter();
    const budget = createBudget(1, meter);

    expect(budget.allowsNewPlay()).toBe(true);
    meter.record(spend(49_999)); // $0.99998
    expect(budget.allowsNewPlay()).toBe(true);
    meter.record(spend(1)); // exactly $1
    expect(budget.allowsNewPlay()).toBe(false);
  });

  it("states how far plays already running can carry the spend past the cap", () => {
    const budget = createBudget(15, createMeter());

    expect(budget.overshootBound({ concurrency: 4, mostExpensivePlayUsd: 0.25 })).toEqual({ plays: 4, usd: 1 });
  });
});
