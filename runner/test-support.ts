// Test-only: a fake Messages client that plays canned responses shaped exactly like the SDK's,
// and builders for those responses. The compiler checks every canned response against the SDK's
// own types, so a wrong shape fails the typecheck. Nothing here reaches the network.

import type {
  BetaContentBlock,
  BetaMessage,
  BetaTextBlock,
  BetaThinkingBlock,
  BetaToolUseBlock,
  BetaUsage,
  MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { CallGate } from "./spending-cap";
import type { MessagesApi } from "./claude-api";

/** One canned answer: a response, an error to throw, or a function of the request. */
export type CannedAnswer = BetaMessage | Error | ((params: MessageCreateParamsNonStreaming) => BetaMessage | Error);

export type FakeMessagesApi = MessagesApi & {
  /** Every request, deep-copied at the moment it was made. */
  readonly requests: readonly MessageCreateParamsNonStreaming[];
};

/** A gate that lets every call through, for tests about something other than the spending cap. */
export const openGate: CallGate = { beforeCall() {} };

/** Plays the answers in order; running out of answers throws, as a test failure should. */
export function fakeMessagesApi(answers: readonly CannedAnswer[]): FakeMessagesApi {
  const requests: MessageCreateParamsNonStreaming[] = [];
  return {
    requests,
    async create(params) {
      requests.push(structuredClone(params));
      const answer = answers[requests.length - 1];
      if (answer === undefined) throw new Error(`The fake Messages API has no answer for request ${requests.length}.`);
      const given = typeof answer === "function" ? answer(params) : answer;
      if (given instanceof Error) throw given;
      return structuredClone(given);
    },
  };
}

/** A fake that answers by a function of the request, without a fixed list. */
export function respondingApi(respond: (params: MessageCreateParamsNonStreaming, index: number) => BetaMessage | Error): FakeMessagesApi {
  const requests: MessageCreateParamsNonStreaming[] = [];
  return {
    requests,
    async create(params) {
      requests.push(structuredClone(params));
      const given = respond(params, requests.length - 1);
      if (given instanceof Error) throw given;
      return structuredClone(given);
    },
  };
}

export const usage = (overrides: Partial<BetaUsage> = {}): BetaUsage => ({
  cache_creation: null,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  fallback_credit: null,
  inference_geo: null,
  input_tokens: 10,
  iterations: null,
  output_tokens: 5,
  output_tokens_details: null,
  server_tool_use: null,
  service_tier: "standard",
  speed: "standard",
  ...overrides,
});

export function message(
  content: BetaContentBlock[],
  options: { readonly stopReason?: BetaMessage["stop_reason"]; readonly model?: string; readonly usage?: BetaUsage; readonly stopDetails?: BetaMessage["stop_details"] } = {},
): BetaMessage {
  return {
    id: "msg_fake",
    container: null,
    content,
    context_management: null,
    diagnostics: null,
    model: options.model ?? "claude-opus-5-5",
    role: "assistant",
    stop_details: options.stopDetails ?? null,
    stop_reason: options.stopReason ?? (content.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn"),
    stop_sequence: null,
    type: "message",
    usage: options.usage ?? usage(),
  };
}

export const thinking = (signature: string, text = ""): BetaThinkingBlock => ({ type: "thinking", thinking: text, signature });
export const text = (value: string): BetaTextBlock => ({ type: "text", text: value, citations: null });
export const toolUse = (id: string, name: string, input: unknown): BetaToolUseBlock => ({ type: "tool_use", id, name, input });
