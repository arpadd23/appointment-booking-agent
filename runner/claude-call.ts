// One Messages request and what can go wrong with it, shared by the Agent's Model, the
// Customer player and the judge. Every response's usage is reported to the meter before it is
// checked, because a refused or cut-off response is billed too. Errors are classified by the
// SDK's typed error classes only, never by message text.

import {
  APIConnectionError,
  APIError,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  ContentTooLargeError,
  InternalServerError,
  NotFoundError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
  RequestTimeoutError,
  UnprocessableEntityError,
} from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { ModelFailure, type JsonValue, type ModelFailureReason, type ModelReply, type ToolCall } from "../src/agent";
import type { CallGate } from "./spending-cap";
import type { MessagesApi } from "./claude-api";
import type { MeterEntry, Role, UsageSink } from "./meter";

/** What exactly went wrong with a Claude call. The neutral reason (for the Trace) follows from it. */
export type ClaudeFailureKind =
  | "refusal"
  | "max_tokens"
  | "context_window_exceeded"
  | "unexpected_stop"
  | "served_by_other_model"
  | "history_not_sendable"
  | "unparseable_output"
  | "connection"
  | "timeout"
  | "rate_limited"
  | "server_error"
  | "bad_request"
  | "authentication"
  | "billing"
  | "permission"
  | "not_found"
  | "too_large"
  | "other_api_error";

const neutralReason: Readonly<Record<ClaudeFailureKind, Exclude<ModelFailureReason, "unknown">>> = {
  refusal: "refused",
  max_tokens: "cut_off",
  context_window_exceeded: "cut_off",
  unexpected_stop: "unusable_reply",
  served_by_other_model: "unusable_reply",
  history_not_sendable: "unusable_reply",
  unparseable_output: "unusable_reply",
  connection: "unavailable",
  timeout: "unavailable",
  rate_limited: "unavailable",
  server_error: "unavailable",
  bad_request: "request_rejected",
  authentication: "request_rejected",
  billing: "request_rejected",
  permission: "request_rejected",
  not_found: "request_rejected",
  too_large: "request_rejected",
  other_api_error: "unavailable",
};

/** A Claude call that gave nothing usable. A ModelFailure, so the Agent loop records its neutral reason. */
export class ClaudeCallError extends ModelFailure {
  constructor(
    readonly kind: ClaudeFailureKind,
    message: string,
    /** The HTTP status of an API error, when there was one. */
    readonly status?: number,
    /** The refusal category the API gave, when it gave one. */
    readonly refusalCategory?: string | null,
  ) {
    super(neutralReason[kind], message);
    this.name = "ClaudeCallError";
  }
}

/** The SDK's typed error, as a ClaudeCallError. Order matters: the specific classes before APIError. */
export function classifyApiError(error: unknown): ClaudeCallError | undefined {
  // Keep the API's own message short; it never contains the key, but it can be long.
  const text = (error: Error) => error.message.slice(0, 300);
  if (error instanceof RequestTimeoutError) return new ClaudeCallError("timeout", text(error), 408);
  if (error instanceof APIConnectionError) return new ClaudeCallError("connection", text(error));
  if (error instanceof RateLimitError) return new ClaudeCallError("rate_limited", text(error), 429);
  if (error instanceof InternalServerError) return new ClaudeCallError("server_error", text(error), error.status);
  if (error instanceof ConflictError) return new ClaudeCallError("server_error", text(error), 409);
  if (error instanceof BadRequestError || error instanceof UnprocessableEntityError) return new ClaudeCallError("bad_request", text(error), error.status);
  if (error instanceof AuthenticationError) return new ClaudeCallError("authentication", text(error), 401);
  if (error instanceof PaymentRequiredError) return new ClaudeCallError("billing", text(error), 402);
  if (error instanceof PermissionDeniedError) return new ClaudeCallError("permission", text(error), 403);
  if (error instanceof NotFoundError) return new ClaudeCallError("not_found", text(error), 404);
  if (error instanceof ContentTooLargeError) return new ClaudeCallError("too_large", text(error), 413);
  if (error instanceof APIError) return new ClaudeCallError("other_api_error", text(error), typeof error.status === "number" ? error.status : undefined);
  return undefined;
}

/** One meter entry per model attempt: `usage.iterations` when the API gave it (a fallback has several), else the top-level usage. */
export function meterEntries(response: BetaMessage, role: Role, requestedModel: string): MeterEntry[] {
  const split = (creation: number, breakdown: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number } | null) =>
    breakdown
      ? { cacheWrite5mTokens: breakdown.ephemeral_5m_input_tokens, cacheWrite1hTokens: breakdown.ephemeral_1h_input_tokens }
      : { cacheWrite5mTokens: creation, cacheWrite1hTokens: 0 };
  const attempts = (response.usage.iterations ?? []).flatMap((iteration) =>
    iteration.type === "message" || iteration.type === "fallback_message" ? [iteration] : [],
  );
  if (attempts.length > 0) {
    return attempts.map((attempt) => ({
      role,
      model: attempt.model ?? requestedModel,
      usage: {
        inputTokens: attempt.input_tokens,
        outputTokens: attempt.output_tokens,
        cacheReadTokens: attempt.cache_read_input_tokens,
        ...split(attempt.cache_creation_input_tokens, attempt.cache_creation),
      },
      ...(attempt.type === "fallback_message" ? { servedByFallback: true } : {}),
    }));
  }
  const { usage } = response;
  return [
    {
      role,
      model: requestedModel,
      usage: {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        ...split(usage.cache_creation_input_tokens ?? 0, usage.cache_creation),
      },
    },
  ];
}

/** True when a model other than the one asked for produced the response. */
export function servedByOtherModel(response: BetaMessage, requestedModel: string): boolean {
  const fallbackServed = (response.usage.iterations ?? []).some((iteration) => iteration.type === "fallback_message");
  const fallbackBlock = response.content.some((block) => block.type === "fallback");
  return fallbackServed || fallbackBlock || !response.model.startsWith(requestedModel);
}

/**
 * Input tokens the API may add around what a request carries: its own instructions for Tools and
 * structured output, and the framing of each message. An assumption, set generously; the API does
 * not publish it.
 */
export const API_OVERHEAD_TOKENS = 2_000;

/** UTF-8 bytes of a value as JSON. */
export function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

/**
 * The most input tokens a request can be billed for, from the request alone: its JSON in UTF-8
 * bytes (a token stands for at least one byte of text, and the JSON adds keys, quotes and
 * settings the model never reads), plus the API overhead. Valid only for a request that replays
 * no thinking, whose tokens its signature does not show; such a request gives its own bound.
 */
export function promptTokensAtMost(params: MessageCreateParamsNonStreaming): number {
  return jsonBytes(params) + API_OVERHEAD_TOKENS;
}

/** The prompt tokens (input, cache reads and writes) and output tokens of a response, the larger attempt of each where there were several. */
export function responseSize(response: BetaMessage, role: Role, requestedModel: string): { readonly promptTokens: number; readonly outputTokens: number } {
  const entries = meterEntries(response, role, requestedModel);
  return {
    promptTokens: Math.max(
      ...entries.map(({ usage }) => usage.inputTokens + usage.cacheReadTokens + usage.cacheWrite5mTokens + usage.cacheWrite1hTokens),
    ),
    outputTokens: Math.max(...entries.map(({ usage }) => usage.outputTokens)),
  };
}

export type CallContext = {
  readonly meter: UsageSink;
  /** Asked before the request is sent: the spending cap and the input allowance. */
  readonly gate: CallGate;
  /** The caller's own bound on the input tokens, for a request that replays thinking. Default: promptTokensAtMost(params). */
  readonly promptTokensAtMost?: number;
  readonly role: Role;
  readonly model: string;
  /** With a fallback asked for, a reply served by the fallback model is accepted; otherwise it is an error. */
  readonly fallbackAllowed: boolean;
};

/** Asks the gate; sends one request; meters the response; rejects with a ClaudeCallError for anything the caller cannot use. */
export async function callClaude(api: MessagesApi, params: MessageCreateParamsNonStreaming, context: CallContext): Promise<BetaMessage> {
  // Throws, and nothing is sent, when the cap is reached or the input may be larger than the allowance.
  context.gate.beforeCall({ role: context.role, promptTokensAtMost: context.promptTokensAtMost ?? promptTokensAtMost(params) });
  let response: BetaMessage;
  try {
    response = await api.create(params);
  } catch (error) {
    // The SDK has already retried what it retries (429, 5xx, connection errors).
    throw classifyApiError(error) ?? error;
  }
  for (const entry of meterEntries(response, context.role, context.model)) context.meter.record(entry);
  switch (response.stop_reason) {
    case "end_turn":
    case "tool_use":
      break;
    case "refusal":
      throw new ClaudeCallError("refusal", "The model declined to answer (stop reason refusal).", undefined, response.stop_details?.category ?? null);
    case "max_tokens":
      throw new ClaudeCallError("max_tokens", `The reply stopped at the token limit of ${params.max_tokens}.`);
    case "model_context_window_exceeded":
      throw new ClaudeCallError("context_window_exceeded", "The reply stopped at the end of the context window.");
    default:
      throw new ClaudeCallError("unexpected_stop", `The reply ended with stop reason ${String(response.stop_reason)}.`);
  }
  if (!context.fallbackAllowed && servedByOtherModel(response, context.model)) {
    throw new ClaudeCallError("served_by_other_model", `Asked for ${context.model}, served by ${response.model}.`);
  }
  return response;
}

/** The neutral reply: the text blocks joined, and every Tool call in order. Thinking blocks stay with the stored turn. */
export function readReply(response: BetaMessage): ModelReply {
  const texts = response.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  const toolCalls: ToolCall[] = response.content.flatMap((block) =>
    block.type === "tool_use" ? [{ id: block.id, name: block.name, input: block.input as JsonValue }] : [],
  );
  return {
    ...(texts.length > 0 ? { text: texts.join("\n\n") } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  };
}

/** The text of a structured-output reply, parsed as JSON. */
export function parsedJson(response: BetaMessage): unknown {
  const texts = response.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  try {
    return JSON.parse(texts.join(""));
  } catch {
    throw new ClaudeCallError("unparseable_output", "The structured reply was not valid JSON.");
  }
}
