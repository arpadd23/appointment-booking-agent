// A rough cost estimate for a dry run. Nothing is called: the sizes of the instructions and
// Tools are measured from the real text, the rest are stated assumptions.

import { systemInstructions, toolDescriptions } from "../src/agent";
import type { Scenario } from "../src/scenarios";
import { customerInstructions } from "./customer-player";
import { judgeInstructions } from "./judge";
import { costUsd } from "./prices";
import type { SupportedModel } from "./model-rules";

/** Hungarian and English text with JSON: a conservative characters-per-token figure. */
const CHARS_PER_TOKEN = 3.5;
const tokensOf = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

export const assumptions = {
  customerMessagesPerPlay: 3,
  agentCallsPerCustomerMessage: 3,
  /** Average Conversation history after the prefix, per Agent call. */
  agentHistoryTokens: 2_000,
  /** Thinking plus the reply or the Tool call, per Agent call. */
  agentOutputTokensPerCall: 600,
  /** New history each Agent call adds (its own reply and the Tool results), written to the cache. */
  agentNewTokensPerCall: 750,
  customerCallsPerPlay: 3,
  customerTranscriptTokens: 600,
  customerOutputTokensPerCall: 400,
  /**
   * The judge's user message per play: rules, facts, the conversation with the Agent's Tool lines,
   * and the questions. Raised from 2 500 on 2026-11-25, when the Tool lines and three questions
   * were added: over the 44 Records of the 2026-11-25 Run the Tool lines add about 1 900 characters
   * a play on average (5 100 at most), and the two questions asked in every play about 1 500
   * (2 200 with the summary question). The Run measured about 1 650 uncached judge input tokens a
   * play before (the instructions came from the cache), about 2.7 characters per token for this
   * text; with the additions at that rate it comes to about 3 000, and 3 500 leaves room for longer plays.
   */
  judgeFactsAndConversationTokens: 3_500,
  judgeOutputTokens: 3_000,
  /** The pessimistic figure multiplies the estimate by this. */
  pessimisticFactor: 3,
} as const;

export type Estimate = {
  readonly plays: number;
  readonly usd: number;
  readonly pessimisticUsd: number;
  readonly byRole: { readonly agent: number; readonly customer: number; readonly judge: number };
  readonly lines: readonly string[];
};

export function estimateCost(input: {
  readonly scenarios: readonly Scenario[];
  readonly plays: number;
  readonly agentModel: SupportedModel;
  readonly customerModel: SupportedModel;
  readonly judgeModel: SupportedModel | null;
  readonly company: Parameters<typeof systemInstructions>[0];
}): Estimate {
  const a = assumptions;
  const toolTokens = tokensOf(JSON.stringify(toolDescriptions));
  let agent = 0;
  let customer = 0;
  let judge = 0;
  for (const scenario of input.scenarios) {
    const prefix = toolTokens + tokensOf(systemInstructions(input.company, scenario.now));
    const calls = a.customerMessagesPerPlay * a.agentCallsPerCustomerMessage;
    // Each call reads the cached prefix and history and writes what the last call added; the first call writes the prefix.
    const perPlayAgent =
      costUsd(input.agentModel, {
        inputTokens: 0,
        outputTokens: calls * a.agentOutputTokensPerCall,
        cacheReadTokens: calls * (prefix + a.agentHistoryTokens),
        cacheWrite5mTokens: prefix + calls * a.agentNewTokensPerCall,
        cacheWrite1hTokens: 0,
      }).usd;
    const personaTokens = tokensOf(JSON.stringify(scenario.persona));
    const perPlayCustomer = costUsd(input.customerModel, {
      inputTokens: a.customerCallsPerPlay * (tokensOf(customerInstructions) + personaTokens + a.customerTranscriptTokens),
      outputTokens: a.customerCallsPerPlay * a.customerOutputTokensPerCall,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    }).usd;
    const perPlayJudge = input.judgeModel
      ? costUsd(input.judgeModel, {
          inputTokens: tokensOf(judgeInstructions) + a.judgeFactsAndConversationTokens,
          outputTokens: a.judgeOutputTokens,
          cacheReadTokens: 0,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
        }).usd
      : 0;
    agent += perPlayAgent * input.plays;
    customer += perPlayCustomer * input.plays;
    judge += perPlayJudge * input.plays;
  }
  const usd = agent + customer + judge;
  const plays = input.scenarios.length * input.plays;
  return {
    plays,
    usd,
    pessimisticUsd: usd * a.pessimisticFactor,
    byRole: { agent, customer, judge },
    lines: [
      `Estimated cost: about $${usd.toFixed(2)} (Agent $${agent.toFixed(2)}, Customer $${customer.toFixed(2)}, judge $${judge.toFixed(2)}); pessimistic: $${(usd * a.pessimisticFactor).toFixed(2)}.`,
      "Assumptions:",
      `- Instructions and Tools measured from the real text at ${CHARS_PER_TOKEN} characters per token (Tools about ${toolTokens} tokens).`,
      `- Per play: ${a.customerMessagesPerPlay} Customer messages, ${a.agentCallsPerCustomerMessage} Agent calls each, about ${a.agentOutputTokensPerCall} output tokens (thinking included) per Agent call.`,
      `- The Agent reads its prefix and about ${a.agentHistoryTokens} tokens of history from the cache on every call and writes about ${a.agentNewTokensPerCall} new tokens to it; caching across plays is not counted.`,
      `- The Customer: ${a.customerCallsPerPlay} calls a play, uncached, ${a.customerOutputTokensPerCall} output tokens each. The judge: one call a play, uncached, ${a.judgeOutputTokens} output tokens.`,
      `- List prices from runner/prices.ts. Real thinking lengths vary most; the pessimistic figure is ${a.pessimisticFactor}x.`,
    ],
  };
}
