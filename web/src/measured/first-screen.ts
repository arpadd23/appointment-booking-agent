// The measured result in one or two sentences, for the page's first screen.

import type { Strings } from "../strings";
import { wholeNumber } from "./format";
import type { ModelResult } from "./measured";

export type FirstScreenResult = {
  readonly outcome: string;
  /** How many were handed to a person; null when that sentence would be wrong or empty. */
  readonly handedOff: string | null;
  /** The same without the examples, for a phone. */
  readonly handedOffShort: string | null;
};

/**
 * What the first screen may say: only for one shown model that played every situation exactly once,
 * so "44 of 44 test scenarios" is literally true. Otherwise null, and the page says only that no
 * model runs on it. The handoff sentence counts among the situations that ended as expected, so it
 * is left out as soon as one did not. It never says a handoff was the required outcome: a Scenario
 * may allow one without requiring it.
 */
export function firstScreenResult(results: readonly ModelResult[], strings: Strings, { reviewBuild }: { readonly reviewBuild: boolean }): FirstScreenResult | null {
  const [result, ...others] = results;
  if (reviewBuild || result === undefined || others.length > 0) return null;
  if (result.playsPerScenario !== 1 || result.played !== result.scenarios || result.errors > 0) return null;
  const handedOff = result.endings.find((row) => row.ending === "handed_off")?.plays ?? 0;
  const says = result.passed === result.played && handedOff > 0;
  return {
    outcome: strings.page.result.outcome(wholeNumber(result.passed, strings), wholeNumber(result.played, strings)),
    handedOff: says ? strings.page.result.handedOff(handedOff) : null,
    handedOffShort: says ? strings.page.result.handedOffShort(handedOff) : null,
  };
}
