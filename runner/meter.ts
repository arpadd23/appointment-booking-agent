// The meter: every model response's usage, in tokens and dollars, with totals per role and per model.

import { costUsd, type TokenUsage } from "./prices";

/** Who a model call was made for: the Agent under test, the simulated Customer, or the judge. */
export type Role = "agent" | "customer" | "judge";
export const roles: readonly Role[] = ["agent", "customer", "judge"];

export type MeterEntry = {
  readonly role: Role;
  /** The model that produced this usage (for a fallback, the fallback model). */
  readonly model: string;
  readonly usage: TokenUsage;
  /** True when a fallback model served the reply instead of the model asked for. */
  readonly servedByFallback?: boolean;
};

export type UsageTotals = {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly usd: number;
};

export type MeterTotals = {
  readonly usd: number;
  readonly byRole: Readonly<Record<Role, UsageTotals>>;
  /** In the order each model first appeared. */
  readonly byModel: Readonly<Record<string, UsageTotals>>;
  /** Models the price table does not know; they were priced at its highest rates. */
  readonly pricedAtHighestRates: readonly string[];
  readonly fallbackServed: Readonly<Record<Role, number>>;
};

/** Anything usage can be reported to. A Claude-backed piece takes one of these. */
export interface UsageSink {
  record(entry: MeterEntry): void;
}

export interface Meter extends UsageSink {
  totalUsd(): number;
  totals(): MeterTotals;
}

const zero: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

function add(totals: UsageTotals, usage: TokenUsage, usd: number): UsageTotals {
  return {
    calls: totals.calls + 1,
    inputTokens: totals.inputTokens + usage.inputTokens,
    outputTokens: totals.outputTokens + usage.outputTokens,
    cacheReadTokens: totals.cacheReadTokens + usage.cacheReadTokens,
    cacheWriteTokens: totals.cacheWriteTokens + usage.cacheWrite5mTokens + usage.cacheWrite1hTokens,
    usd: totals.usd + usd,
  };
}

export function createMeter(): Meter {
  let usd = 0;
  const byRole: Record<Role, UsageTotals> = { agent: zero, customer: zero, judge: zero };
  const byModel = new Map<string, UsageTotals>();
  const unknown = new Set<string>();
  const fallbackServed: Record<Role, number> = { agent: 0, customer: 0, judge: 0 };
  return {
    record({ role, model, usage, servedByFallback }) {
      const cost = costUsd(model, usage);
      if (cost.pricedAs === "highest_rates") unknown.add(model);
      usd += cost.usd;
      byRole[role] = add(byRole[role], usage, cost.usd);
      byModel.set(model, add(byModel.get(model) ?? zero, usage, cost.usd));
      if (servedByFallback) fallbackServed[role]++;
    },
    totalUsd: () => usd,
    totals: () => ({
      usd,
      byRole: { ...byRole },
      byModel: Object.fromEntries(byModel),
      pricedAtHighestRates: [...unknown],
      fallbackServed: { ...fallbackServed },
    }),
  };
}
