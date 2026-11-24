// The spending cap of a Run, in dollars. It is checked before each play starts; plays already
// running are let finish, so the spend can pass the cap by at most what those plays cost.

import type { Meter } from "./meter";

export interface Budget {
  readonly capUsd: number;
  /** True while the meter's total is below the cap. */
  allowsNewPlay(): boolean;
  /**
   * The most the spend can pass the cap by: when the cap is reached, at most `concurrency` plays
   * are running (the one that reached it among them), and each costs at most the most expensive play.
   */
  overshootBound(options: { readonly concurrency: number; readonly mostExpensivePlayUsd: number }): {
    readonly plays: number;
    readonly usd: number;
  };
}

export function createBudget(capUsd: number, meter: Meter): Budget {
  if (!Number.isFinite(capUsd) || capUsd <= 0) throw new Error(`The budget must be a positive number of dollars, not ${capUsd}.`);
  return {
    capUsd,
    allowsNewPlay: () => meter.totalUsd() < capUsd,
    overshootBound: ({ concurrency, mostExpensivePlayUsd }) => ({ plays: concurrency, usd: concurrency * mostExpensivePlayUsd }),
  };
}
