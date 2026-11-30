// A Model (src/agent/model.ts) backed by Claude through the Messages API, for one Conversation.
//
// The project runs its own agent loop (ADR 0001): each call of `next` is one model request.
// The history the API sees is append-only, and every assistant turn is replayed exactly as it
// was received, thinking blocks included, which the neutral history does not carry. So this
// Model keeps every reply it gave, and matches each Agent turn of the neutral history to it.

import type {
  BetaContentBlock,
  BetaMessage,
  BetaMessageParam,
  BetaTool,
  MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import {
  inputSchema,
  type HistoryEntry,
  type Model,
  type ModelInput,
  type ModelReply,
  type ToolCall,
  type ToolDescription,
} from "../src/agent";
import type { CallGate } from "./spending-cap";
import { API_OVERHEAD_TOKENS, ClaudeCallError, callClaude, jsonBytes, readReply, responseSize } from "./claude-call";
import type { MessagesApi } from "./claude-api";
import type { Role, UsageSink } from "./meter";
import { DEFAULT_MAX_TOKENS, requestSettings, type Effort, type SupportedModel } from "./model-rules";

export type ClaudeModelOptions = {
  readonly api: MessagesApi;
  readonly model: SupportedModel;
  /** Where every response's usage goes. */
  readonly meter: UsageSink;
  /** Asked before every call: the spending cap and the input allowance. */
  readonly gate: CallGate;
  /** Whom the calls are for, for the meter. Default "agent". */
  readonly role?: Role;
  /** Default: the model's default for the role (model-rules.ts). */
  readonly effort?: Effort;
  /** Ask for the server-side refusal fallback where the model has one. Default false (see model-rules.ts). */
  readonly fallback?: boolean;
  /** Default 16 000: room for thinking as well as the reply. */
  readonly maxTokens?: number;
};

/** The Tools as strict tool definitions; the last one carries the cache breakpoint that covers them all. */
function toolDefinitions(tools: readonly ToolDescription[]): BetaTool[] {
  return tools.map((tool, index): BetaTool => {
    const definition: BetaTool = {
      name: tool.name,
      description: tool.description,
      strict: true,
      input_schema: inputSchema(tool.inputShape) as BetaTool.InputSchema,
    };
    return index === tools.length - 1 ? { ...definition, cache_control: { type: "ephemeral" } } : definition;
  });
}

/** A reply as this Model received it and as it handed it to the loop. */
type GivenReply = { readonly reply: ModelReply; readonly content: readonly BetaContentBlock[] };

function normalisedText(text: string | undefined): string {
  return text === undefined || text.trim() === "" ? "" : text;
}

function isEmpty(reply: ModelReply): boolean {
  return normalisedText(reply.text) === "" && (reply.toolCalls ?? []).length === 0;
}

function sameCalls(a: readonly ToolCall[], b: readonly ToolCall[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Thrown when the neutral history cannot be sent as it is: a bug, never something to work around by editing history. */
function notSendable(why: string): ClaudeCallError {
  return new ClaudeCallError("history_not_sendable", `The history cannot be sent to the Messages API: ${why}`);
}

/**
 * The user turn sent before a System note that follows an assistant turn, because a system
 * message must follow a user message. Fixed text from code: it carries no instruction and says
 * that it is not from the Customer. The note itself always travels as a system message.
 */
export const NO_NEW_CUSTOMER_MESSAGE = "[No new message from the Customer. This line is from the system.]";

/**
 * The Messages API history for the neutral history. Each Agent turn is the stored reply it came
 * from, replayed exactly. Replies the loop did not add (empty ones) are left out entirely.
 */
function apiMessages(history: readonly HistoryEntry[], given: readonly GivenReply[]): BetaMessageParam[] {
  const messages: BetaMessageParam[] = [];
  let next = 0;
  const previousRole = () => messages.at(-1)?.role;
  for (const [index, entry] of history.entries()) {
    if (previousRole() === "system" && entry.kind !== "agent_turn") {
      throw notSendable(`entry ${index + 1} (${entry.kind}) would follow a system message, which only an assistant turn may follow`);
    }
    switch (entry.kind) {
      case "customer_message":
        messages.push({ role: "user", content: entry.text });
        break;
      case "agent_turn": {
        while (next < given.length && isEmpty((given[next] as GivenReply).reply)) next++;
        const stored = given[next];
        if (!stored || normalisedText(stored.reply.text) !== normalisedText(entry.text) || !sameCalls(stored.reply.toolCalls ?? [], entry.toolCalls)) {
          throw notSendable(`Agent turn at entry ${index + 1} is not the next reply this model gave`);
        }
        next++;
        messages.push({ role: "assistant", content: structuredClone([...stored.content]) });
        break;
      }
      case "tool_results": {
        const last = messages.at(-1);
        const calls = last?.role === "assistant" && Array.isArray(last.content) ? last.content.filter((block) => block.type === "tool_use") : [];
        const callIds = calls.map((block) => (block as { id: string }).id);
        const resultIds = entry.results.map((result) => result.toolCallId);
        if (JSON.stringify(callIds) !== JSON.stringify(resultIds)) {
          throw notSendable(`the Tool results at entry ${index + 1} do not answer the Tool calls of the turn before`);
        }
        messages.push({
          role: "user",
          content: entry.results.map((result) => ({
            type: "tool_result" as const,
            tool_use_id: result.toolCallId,
            content: JSON.stringify(result.output),
            // A Refusal and an invalid call are results the model reads; the API marks them as errors.
            ...(result.outcome === "ok" ? {} : { is_error: true }),
          })),
        });
        break;
      }
      case "system_note":
        if (previousRole() === "user") {
          // A mid-conversation system message must follow a user message (here a Customer message or Tool results).
          messages.push({ role: "system", content: entry.text });
        } else if (previousRole() === "assistant") {
          // A system message may not follow an assistant turn: the fixed user turn goes first, then the note,
          // which is then last or followed by the next assistant turn (checked at the top of the loop).
          messages.push({ role: "user", content: NO_NEW_CUSTOMER_MESSAGE });
          messages.push({ role: "system", content: entry.text });
        } else {
          throw notSendable(`the System note at entry ${index + 1} has nothing before it that a note may follow`);
        }
        break;
    }
  }
  if (given.slice(next).some((stored) => !isEmpty(stored.reply))) {
    throw notSendable("a reply this model gave is missing from the history");
  }
  return messages;
}

export function claudeModel(options: ClaudeModelOptions): Model {
  const { api, model, meter } = options;
  const role = options.role ?? "agent";
  const settings = requestSettings({
    model,
    role,
    ...(options.effort === undefined ? {} : { effort: options.effort }),
    ...(options.fallback === undefined ? {} : { fallback: options.fallback }),
    replaysThinking: true,
  });
  const given: GivenReply[] = [];
  /** The prefix of the first request; it must not change within the Conversation. */
  let prefix: string | undefined;
  /** The last request's message count, and the input and output tokens the API reported for it. */
  let last: { readonly messageCount: number; readonly promptTokens: number; readonly outputTokens: number } | undefined;

  return {
    async next(input: ModelInput): Promise<ModelReply> {
      const thisPrefix = JSON.stringify([input.instructions, input.tools]);
      if (prefix !== undefined && thisPrefix !== prefix) {
        throw notSendable("the instructions or Tools changed within the Conversation");
      }
      prefix = thisPrefix;
      const params: MessageCreateParamsNonStreaming = {
        model,
        max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
        system: [{ type: "text", text: input.instructions, cache_control: { type: "ephemeral" } }],
        tools: toolDefinitions(input.tools),
        tool_choice: { type: "auto" },
        messages: apiMessages(input.history, given),
        thinking: settings.thinking,
        output_config: { effort: settings.effort },
        // Automatic caching of the growing Conversation, on top of the explicit breakpoints on the Tools and instructions.
        cache_control: { type: "ephemeral" },
        betas: [...settings.betas],
        ...(settings.fallbacks === null ? {} : { fallbacks: settings.fallbacks }),
      };
      // The history is append-only, so this request is the last one, plus the reply it got (at
      // most its output tokens, thinking included), plus what came after (Tool results, notes,
      // Customer messages: at most one token a byte). A first request replays no thinking, so
      // callClaude bounds it by its size alone.
      const bound =
        last === undefined
          ? undefined
          : last.promptTokens + last.outputTokens + jsonBytes(params.messages.slice(last.messageCount)) + API_OVERHEAD_TOKENS;
      const response: BetaMessage = await callClaude(api, params, {
        meter,
        gate: options.gate,
        role,
        model,
        fallbackAllowed: settings.fallbacks !== null,
        ...(bound === undefined ? {} : { promptTokensAtMost: bound }),
      });
      last = { messageCount: params.messages.length, ...responseSize(response, role, model) };
      const reply = readReply(response);
      given.push({ reply, content: structuredClone(response.content) });
      return reply;
    },
  };
}

