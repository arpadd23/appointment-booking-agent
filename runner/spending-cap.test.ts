import { describe, expect, it } from "vitest";
import { HarnessStop } from "../src/agent";
import { createSpendingCap, InputAllowanceExceeded, SpendingCapReached, spendingBound } from "./spending-cap";
import { createMeter } from "./meter";

const spend = (outputTokens: number) => ({
  role: "agent" as const,
  model: "claude-opus-5-5",
  usage: { inputTokens: 0, outputTokens, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 },
});

describe("The spending cap", () => {
  it("refuses a cap that is not a positive number of dollars", () => {
    expect(() => createSpendingCap({ capUsd: 0, meter: createMeter(), inputAllowanceTokens: 1000 })).toThrow(/positive/);
    expect(() => createSpendingCap({ capUsd: Number.NaN, meter: createMeter(), inputAllowanceTokens: 1000 })).toThrow(/positive/);
  });

  it("lets a model call through while the meter is below the cap, and stops every call once it has reached it", () => {
    const meter = createMeter();
    const cap = createSpendingCap({ capUsd: 1, meter, inputAllowanceTokens: 1000 });

    expect(() => cap.beforeCall({ role: "agent", promptTokensAtMost: 10 })).not.toThrow();
    meter.record(spend(49_999)); // $0.99998
    expect(() => cap.beforeCall({ role: "customer", promptTokensAtMost: 10 })).not.toThrow();
    expect(cap.stoppedCalls()).toBe(0);
    meter.record(spend(1)); // exactly $1

    expect(() => cap.beforeCall({ role: "judge", promptTokensAtMost: 10 })).toThrow(SpendingCapReached);
    expect(() => cap.beforeCall({ role: "agent", promptTokensAtMost: 10 })).toThrow(SpendingCapReached);
    expect(cap.allowsNewPlay()).toBe(false);
    expect(cap.stoppedCalls()).toBe(2);
  });

  it("stops a call whose input may be larger than the input allowance, because the stated bound assumes no call is larger", () => {
    const cap = createSpendingCap({ capUsd: 1, meter: createMeter(), inputAllowanceTokens: 1000 });

    expect(() => cap.beforeCall({ role: "agent", promptTokensAtMost: 1000 })).not.toThrow();
    expect(() => cap.beforeCall({ role: "agent", promptTokensAtMost: 1001 })).toThrow(InputAllowanceExceeded);
    expect(cap.allowsNewPlay()).toBe(true);
  });

  it("states the worst case: Claude Sonnet 5.5 in every role, one call at a time, 8 000 output and 60 000 input tokens a call", () => {
    const bound = spendingBound({
      capUsd: 0.5,
      concurrency: 1,
      maxTokens: 8_000,
      inputAllowanceTokens: 60_000,
      agent: { model: "claude-sonnet-5-5", fallback: false },
      customer: { model: "claude-sonnet-5-5", fallback: true },
      judge: { model: "claude-sonnet-5-5", fallback: true },
    });

    // One attempt: 60 000 input tokens at the 5-minute cache-write rate ($2.50) is $0.15, 8 000 output at $10 is $0.08.
    // The Customer and the Judge ask for the refusal fallback, whose only target is claude-sonnet-5 (same rates): two attempts.
    expect(bound.worstCallUsd.agent).toBeCloseTo(0.23, 10);
    expect(bound.worstCallUsd.customer).toBeCloseTo(0.46, 10);
    expect(bound.worstCallUsd.judge).toBeCloseTo(0.46, 10);
    expect(bound.overshootUsd).toBeCloseTo(0.46, 10);
    expect(bound.cannotExceedUsd).toBeCloseTo(0.96, 10);
  });

  it("multiplies the most expensive call by the concurrency, and counts every permitted fallback target as one more attempt", () => {
    const bound = spendingBound({
      capUsd: 15,
      concurrency: 4,
      maxTokens: 16_000,
      inputAllowanceTokens: 60_000,
      agent: { model: "claude-opus-5-5", fallback: false },
      customer: { model: "claude-haiku-5-5", fallback: true },
      judge: { model: "claude-opus-5-5", fallback: true },
    });

    // Opus 5.5: 0.06M x $5 + 0.016M x $20 = $0.62. Its fallback targets Opus 5 and Opus 4.8: 0.06M x $6.25 + 0.016M x $25 = $0.775 each.
    expect(bound.worstCallUsd.agent).toBeCloseTo(0.62, 10);
    expect(bound.worstCallUsd.judge).toBeCloseTo(2.17, 10);
    // Haiku 5.5 has no server-side fallback: 0.06M x $0.125 + 0.016M x $0.50.
    expect(bound.worstCallUsd.customer).toBeCloseTo(0.0155, 10);
    expect(bound.overshootUsd).toBeCloseTo(8.68, 10);
    expect(bound.cannotExceedUsd).toBeCloseTo(23.68, 10);
  });

  it("prices an allowance above a long-prompt limit at the long-prompt rates, and leaves out a role that makes no calls", () => {
    const bound = spendingBound({
      capUsd: 1,
      concurrency: 2,
      maxTokens: 16_000,
      inputAllowanceTokens: 150_000,
      agent: { model: "claude-haiku-5-5", fallback: true },
      customer: { model: "claude-haiku-5-5", fallback: true },
      judge: null,
    });

    // Above 100 000 prompt tokens Haiku 5.5 costs $0.625 for 5-minute cache writes and $2.50 for output.
    expect(bound.worstCallUsd.agent).toBeCloseTo(0.13375, 10);
    expect(bound.worstCallUsd.judge).toBeNull();
    expect(bound.overshootUsd).toBeCloseTo(0.2675, 10);
  });

  it("stops in a way the Agent loop lets through instead of handing off", () => {
    expect(new SpendingCapReached({ capUsd: 1, spentUsd: 1, role: "agent" })).toBeInstanceOf(HarnessStop);
    expect(new InputAllowanceExceeded({ role: "agent", promptTokensAtMost: 2, allowanceTokens: 1 })).toBeInstanceOf(HarnessStop);
  });
});
