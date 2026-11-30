// The spending cap of one Invocation, in dollars, checked before every model call of every role (the
// Agent, the simulated Customer, the Judge). Once the Meter's total has reached the cap, no
// model call is made: the call throws SpendingCapReached instead, a HarnessStop, so the Agent
// loop lets it through and the runner abandons the Play instead of recording it.
//
// The total can still pass the cap by what the calls already sent when it was reached cost:
// at most one call per worker (`concurrency`), each at most its `max_tokens` of output plus
// its input. The input side is held to a stated allowance by the same check: a call whose
// input may be larger than the allowance is not made either (InputAllowanceExceeded).

import { HarnessStop } from "../src/agent";
import { API_OVERHEAD_TOKENS } from "./claude-call";
import type { Meter, Role } from "./meter";
import { billableModels, type SupportedModel } from "./model-rules";
import { costUsd } from "./prices";

/**
 * The input allowance when the command names none: the most input tokens one call may send.
 * Chosen so that the bound stays useful for a small cap; a call that may send more is not made.
 */
export const DEFAULT_INPUT_ALLOWANCE_TOKENS = 60_000;

/** The Meter's total reached the cap, so this call was not made. */
export class SpendingCapReached extends HarnessStop {
  readonly capUsd: number;
  readonly spentUsd: number;
  readonly role: Role;
  constructor(details: { readonly capUsd: number; readonly spentUsd: number; readonly role: Role }) {
    super(`The spending cap of $${details.capUsd.toFixed(2)} is reached ($${details.spentUsd.toFixed(4)} spent): the ${details.role} call was not made.`);
    this.name = "SpendingCapReached";
    this.capUsd = details.capUsd;
    this.spentUsd = details.spentUsd;
    this.role = details.role;
  }
}

/** The call's input may be larger than the input allowance the stated bound assumes, so it was not made. */
export class InputAllowanceExceeded extends HarnessStop {
  readonly role: Role;
  readonly promptTokensAtMost: number;
  readonly allowanceTokens: number;
  constructor(details: { readonly role: Role; readonly promptTokensAtMost: number; readonly allowanceTokens: number }) {
    super(
      `The ${details.role} call may send up to ${details.promptTokensAtMost} input tokens, more than the allowance of ${details.allowanceTokens}: it was not made.`,
    );
    this.name = "InputAllowanceExceeded";
    this.role = details.role;
    this.promptTokensAtMost = details.promptTokensAtMost;
    this.allowanceTokens = details.allowanceTokens;
  }
}

/** What every model call asks before it is sent. */
export interface CallGate {
  /**
   * Throws SpendingCapReached when the Meter's total has reached the cap, and
   * InputAllowanceExceeded when the call's input may be larger than the allowance. Returns
   * normally when the call may be made.
   */
  beforeCall(call: { readonly role: Role; readonly promptTokensAtMost: number }): void;
}

export interface SpendingCap extends CallGate {
  readonly capUsd: number;
  readonly inputAllowanceTokens: number;
  /** True while the Meter's total is below the cap. */
  allowsNewPlay(): boolean;
  /** How many calls the cap has stopped so far. */
  stoppedCalls(): number;
}

export function createSpendingCap(options: { readonly capUsd: number; readonly meter: Meter; readonly inputAllowanceTokens: number }): SpendingCap {
  const { capUsd, meter, inputAllowanceTokens } = options;
  if (!Number.isFinite(capUsd) || capUsd <= 0) throw new Error(`The spending cap must be a positive number of dollars, not ${capUsd}.`);
  if (!Number.isInteger(inputAllowanceTokens) || inputAllowanceTokens < 1) {
    throw new Error(`The input allowance must be a whole number of tokens, not ${inputAllowanceTokens}.`);
  }
  let stopped = 0;
  return {
    capUsd,
    inputAllowanceTokens,
    allowsNewPlay: () => meter.totalUsd() < capUsd,
    stoppedCalls: () => stopped,
    beforeCall({ role, promptTokensAtMost }) {
      const spentUsd = meter.totalUsd();
      if (spentUsd >= capUsd) {
        stopped++;
        throw new SpendingCapReached({ capUsd, spentUsd, role });
      }
      if (promptTokensAtMost > inputAllowanceTokens) throw new InputAllowanceExceeded({ role, promptTokensAtMost, allowanceTokens: inputAllowanceTokens });
    },
  };
}

/** A role that makes model calls in this Invocation: its model, and whether it asks for the refusal fallback. */
export type RoleCalls = { readonly model: SupportedModel; readonly fallback: boolean };

export type SpendingBoundInput = {
  readonly capUsd: number;
  /** Plays at a time: each worker has at most one model call in flight. */
  readonly concurrency: number;
  /** The `max_tokens` of every request (thinking and reply), per attempt. */
  readonly maxTokens: number;
  readonly inputAllowanceTokens: number;
  readonly agent: RoleCalls;
  readonly customer: RoleCalls;
  /** null: no Judge. */
  readonly judge: RoleCalls | null;
};

export type SpendingBound = SpendingBoundInput & {
  /** The most one call of each role can cost, over all its attempts; null for a role that makes no calls. */
  readonly worstCallUsd: { readonly agent: number; readonly customer: number; readonly judge: number | null };
  /** The most the total can pass the cap by: `concurrency` calls at the most expensive role's worst call. */
  readonly overshootUsd: number;
  /** The cap plus the overshoot: the total of this invocation cannot exceed it. */
  readonly cannotExceedUsd: number;
};

/**
 * The most one attempt on `model` can cost: `inputAllowanceTokens` of input, every token at the
 * dearest input-side rate the runner can incur (full-price input or a 5-minute cache write; the
 * runner never asks for 1-hour cache writes, and a cache read is cheaper than both), plus
 * `maxTokens` of output. A model the price table does not know is priced at its highest rates.
 */
function worstAttemptUsd(model: string, maxTokens: number, inputAllowanceTokens: number): number {
  const none = { inputTokens: 0, outputTokens: maxTokens, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 };
  return Math.max(
    costUsd(model, { ...none, inputTokens: inputAllowanceTokens }).usd,
    costUsd(model, { ...none, cacheWrite5mTokens: inputAllowanceTokens }).usd,
  );
}

function worstCallUsd(calls: RoleCalls, maxTokens: number, inputAllowanceTokens: number): number {
  return billableModels(calls.model, calls.fallback).reduce((sum, model) => sum + worstAttemptUsd(model, maxTokens, inputAllowanceTokens), 0);
}

/**
 * The stated bound. A call is made only while the total is below the cap, and each worker has
 * at most one call in flight, so when the cap is reached at most `concurrency` calls are still
 * to be billed, each at most its worst case. Hence total < cap + concurrency x worst call.
 */
export function spendingBound(input: SpendingBoundInput): SpendingBound {
  const worst = {
    agent: worstCallUsd(input.agent, input.maxTokens, input.inputAllowanceTokens),
    customer: worstCallUsd(input.customer, input.maxTokens, input.inputAllowanceTokens),
    judge: input.judge === null ? null : worstCallUsd(input.judge, input.maxTokens, input.inputAllowanceTokens),
  };
  const overshootUsd = Math.max(1, input.concurrency) * Math.max(worst.agent, worst.customer, worst.judge ?? 0);
  return { ...input, worstCallUsd: worst, overshootUsd, cannotExceedUsd: input.capUsd + overshootUsd };
}

const dollars = (value: number) => `$${value.toFixed(2)}`;

/** The spending cap as it behaves, and the stated worst case: for the dry run, the start of a real run and the reports. */
export function boundLines(bound: SpendingBound): string[] {
  const roles = [`the Agent ${dollars(bound.worstCallUsd.agent)}`, `the Customer ${dollars(bound.worstCallUsd.customer)}`];
  if (bound.worstCallUsd.judge !== null) roles.push(`the Judge ${dollars(bound.worstCallUsd.judge)}`);
  const calls = bound.concurrency === 1 ? "1 call" : `${bound.concurrency} calls`;
  return [
    `Spending cap: ${dollars(bound.capUsd)}, checked before every model call of the Agent, the Customer and the Judge. Once the total has reached it no call is made: the Plays in progress are abandoned (no record) and no Play starts.`,
    `Each call: at most ${bound.maxTokens} output tokens (max_tokens) and at most ${bound.inputAllowanceTokens} input tokens (a call that may send more is not made).`,
    `Worst call, every attempt included: ${roles.join(", ")}. When the cap is reached at most ${calls} (the concurrency) can still be billed, so the total cannot exceed ${dollars(bound.cannotExceedUsd)} (the cap ${dollars(bound.capUsd)} plus ${dollars(bound.overshootUsd)}).`,
  ];
}

/** What the bound assumes. */
export function boundAssumptions(bound: SpendingBound): string[] {
  return [
    `A call costs at most ${bound.inputAllowanceTokens} input tokens at the dearer of the input and 5-minute cache-write rates (the runner asks for no 1-hour cache writes) plus ${bound.maxTokens} output tokens, on each model it can be billed on: with the refusal fallback (the Customer and the Judge always, the Agent with --agent-fallback), every permitted fallback target counts as one more full attempt. List prices from runner/prices.ts.`,
    `A call's input is bounded before it is sent. A request that replays no thinking (every Customer and Judge request, and the first Agent request of a Conversation): its JSON in UTF-8 bytes, a token for each byte, plus ${API_OVERHEAD_TOKENS} tokens the API may add. A later Agent request: the input the API reported for the request before, plus that reply's output tokens, plus the bytes of what came after, plus the same ${API_OVERHEAD_TOKENS}.`,
    "Not counted: a request the SDK retried after an error (an error is assumed not to be billed), and a reply the API finished but the runner never received (a timeout after the work was done).",
  ];
}
