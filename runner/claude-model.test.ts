import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  OverloadedError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import type { BetaFallbackBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { describe, expect, it } from "vitest";
import { startConversation, systemInstructions, toolDescriptions } from "../src/agent";
import { createFrontDesk } from "../src/front-desk";
import { fixedClock, kata, setupWith } from "../src/front-desk/test-support";
import { createSpendingCap, InputAllowanceExceeded, SpendingCapReached } from "./spending-cap";
import { ClaudeCallError } from "./claude-call";
import { claudeModel, NO_NEW_CUSTOMER_MESSAGE, type ClaudeModelOptions } from "./claude-model";
import { createMeter } from "./meter";
import { fakeMessagesApi, message, openGate, text, thinking, toolUse, usage, type CannedAnswer } from "./test-support";

// The small test setup: one Technician, one Service ("socket", 18 000 Ft), Service area 111.
// "Now" is Tuesday 24 November 2026, 10:00.

function conversationWithClaude(answers: readonly CannedAnswer[], options: Partial<ClaudeModelOptions> = {}) {
  const api = fakeMessagesApi(answers);
  const meter = createMeter();
  const clock = fixedClock("2026-11-24T10:00");
  const setup = setupWith();
  const frontDesk = createFrontDesk(setup, clock);
  const model = claudeModel({ api, model: "claude-opus-5-5", meter, role: "agent", gate: openGate, ...options });
  const conversation = startConversation({ frontDesk, model, clock, contact: kata.contact });
  return { api, meter, frontDesk, conversation, instructions: systemInstructions(frontDesk.company(), "2026-11-24T10:00") };
}

describe("Claude-backed Model: the first request", () => {
  it("sends the instructions and the Tools as a cacheable prefix, the Customer message, and the model's settings", async () => {
    const { api, conversation, instructions } = conversationWithClaude([message([thinking("sig-1"), text("Jó napot! Miben segíthetek?")])]);

    await conversation.customerSays("Jó napot!");

    const request = api.requests[0];
    expect(request).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: [{ type: "text", text: instructions, cache_control: { type: "ephemeral" } }],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: "Jó napot!" }],
      thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "error" } },
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      betas: ["thinking-binding-controls-2026-08-01"],
    });
    expect(request).not.toHaveProperty("fallbacks");
    expect(request?.tools?.map((tool) => ("name" in tool ? tool.name : undefined))).toEqual(toolDescriptions.map((tool) => tool.name));
  });

  it("turns each Tool's input shape into a strict JSON Schema that allows no other properties, nested objects too", async () => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")])]);

    await conversation.customerSays("Jó napot!");

    const tools = api.requests[0]?.tools ?? [];
    const book = tools.find((tool) => "name" in tool && tool.name === "book_appointment");
    expect(book).toEqual({
      name: "book_appointment",
      description: toolDescriptions.find((tool) => tool.name === "book_appointment")?.description,
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          slot_id: { type: "string", description: "The id of a Slot returned by find_slots." },
          customer_name: { type: "string", description: "The Customer's name as they gave it." },
          address: {
            type: "object",
            description: "The address to visit.",
            properties: {
              postcode: { type: "string", description: "Four-digit Hungarian postcode." },
              city: { type: "string", description: "City, e.g. Budapest." },
              street: { type: "string", description: "Street, house number and anything else needed to find the door." },
            },
            required: ["postcode", "city", "street"],
            additionalProperties: false,
          },
        },
        required: ["slot_id", "customer_name", "address"],
        additionalProperties: false,
      },
    });
    const handOff = tools.find((tool) => "name" in tool && tool.name === "hand_off");
    expect(handOff).toMatchObject({ input_schema: { properties: { reason: { type: "string", enum: expect.arrayContaining(["emergency", "cannot_finish"]) } } } });
  });

  it("marks the last Tool as a cache breakpoint, so the Tools are shared by every Conversation", async () => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")])]);

    await conversation.customerSays("Jó napot!");

    const tools = api.requests[0]?.tools ?? [];
    expect(tools.at(-1)).toMatchObject({ name: "hand_off", cache_control: { type: "ephemeral" } });
    expect(tools.slice(0, -1).filter((tool) => "cache_control" in tool)).toEqual([]);
  });
});

const findSlots = { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" };

describe("Claude-backed Model: reading the reply", () => {
  it("passes text to the Customer and ignores thinking blocks", async () => {
    const { conversation } = conversationWithClaude([message([thinking("sig-1"), text("Jó napot!"), text("Miben segíthetek?")])]);

    const sent = await conversation.customerSays("Szia!");

    expect(sent).toEqual([{ kind: "agent_message", text: "Jó napot!\n\nMiben segíthetek?" }]);
  });

  it("carries out the Tool calls of a reply, with their ids and parsed inputs", async () => {
    const { conversation } = conversationWithClaude([
      message([thinking("sig-1"), toolUse("toolu_1", "list_services", {}), toolUse("toolu_2", "find_slots", findSlots)]),
      message([text("Szerdán 8-kor tudunk menni.")]),
    ]);

    await conversation.customerSays("Kérek egy konnektort szerdára.");

    const calls = conversation.trace().events.flatMap((event) => (event.type === "tool_call" ? [[event.toolCallId, event.name, event.input]] : []));
    expect(calls).toEqual([
      ["toolu_1", "list_services", {}],
      ["toolu_2", "find_slots", findSlots],
    ]);
  });
});

describe("Claude-backed Model: the history it sends back", () => {
  it("replays the assistant turn exactly as received, thinking blocks included, and answers all its Tool calls in one user message", async () => {
    const firstReply = message([
      thinking("sig-1"),
      toolUse("toolu_1", "list_services", {}),
      toolUse("toolu_2", "find_slots", { ...findSlots, not_before: "25:00" }),
    ]);
    const { api, conversation } = conversationWithClaude([firstReply, message([thinking("sig-2"), text("Szerdán reggel jó?")])]);

    await conversation.customerSays("Kérek egy konnektort szerdára.");

    const messages = api.requests[1]?.messages ?? [];
    expect(messages).toHaveLength(3);
    expect(messages[1]).toEqual({ role: "assistant", content: firstReply.content });
    const results = messages[2];
    expect(results?.role).toBe("user");
    expect(results?.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_1", content: expect.stringContaining('"listed_price_forints":18000') },
      { type: "tool_result", tool_use_id: "toolu_2", content: expect.stringContaining("invalid_tool_call"), is_error: true },
    ]);
  });

  it("marks a Front desk Refusal as an error result, with its reason readable", async () => {
    const { api, conversation } = conversationWithClaude([
      message([toolUse("toolu_1", "cancel_appointment", { appointment_id: "appointment-9" })]),
      message([text("Nem találom ezt az időpontot.")]),
    ]);

    await conversation.customerSays("Mondja le a foglalásomat.");

    expect(api.requests[1]?.messages[2]?.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_1", content: expect.stringContaining('"reason":"appointment_not_found"'), is_error: true },
    ]);
  });

  it("only ever appends: every request starts with the whole of the request before it, across Customer messages", async () => {
    const { api, conversation } = conversationWithClaude([
      message([thinking("sig-1"), toolUse("toolu_1", "list_services", {})]),
      message([thinking("sig-2"), text("A konnektor 18 000 Ft. Mikorra kéri?")]),
      message([thinking("sig-3"), toolUse("toolu_2", "find_slots", findSlots)]),
      message([thinking("sig-4"), text("Szerdán 8:00-kor jó?")]),
    ]);

    await conversation.customerSays("Mennyibe kerül egy konnektor?");
    await conversation.customerSays("Szerdára kérném.");

    const requests = api.requests;
    expect(requests).toHaveLength(4);
    for (let index = 1; index < requests.length; index++) {
      const before = requests[index - 1];
      const after = requests[index];
      expect(after?.messages.slice(0, before?.messages.length)).toEqual(before?.messages);
      expect(after?.system).toEqual(before?.system);
      expect(after?.tools).toEqual(before?.tools);
    }
    const thinkingSent = (requests[3]?.messages ?? []).flatMap((entry) =>
      Array.isArray(entry.content) ? entry.content.flatMap((block) => (block.type === "thinking" ? [block.signature] : [])) : [],
    );
    expect(thinkingSent).toEqual(["sig-1", "sig-2", "sig-3"]);
  });
});

describe("Claude-backed Model: System notes and replies the loop did not keep", () => {
  it("after an empty reply to a Customer message, sends the note as a system message right after the Customer message, without the empty reply", async () => {
    const { api, conversation } = conversationWithClaude([message([thinking("sig-empty")]), message([thinking("sig-2"), text("Jó napot!")])]);

    const sent = await conversation.customerSays("Jó napot!");

    expect(sent).toEqual([{ kind: "agent_message", text: "Jó napot!" }]);
    expect(api.requests[1]?.messages).toEqual([
      { role: "user", content: "Jó napot!" },
      { role: "system", content: expect.stringContaining("neither text nor a Tool call") },
    ]);
  });

  it("after an empty reply to Tool results, sends the note as a system message right after the Tool results", async () => {
    const { api, conversation } = conversationWithClaude([
      message([toolUse("toolu_1", "list_services", {})]),
      message([thinking("sig-empty")]),
      message([text("A konnektor 18 000 Ft.")]),
    ]);

    await conversation.customerSays("Mennyibe kerül egy konnektor?");

    const messages = api.requests[2]?.messages ?? [];
    expect(messages.map((entry) => entry.role)).toEqual(["user", "assistant", "user", "system"]);
    expect(messages[3]).toEqual({ role: "system", content: expect.stringContaining("neither text nor a Tool call") });
  });

  it("after an Agent turn a guard blocked, sends a fixed user turn that is not from the Customer, then the note as a real system message", async () => {
    const blocked = message([thinking("sig-1"), text("A konnektor 22 000 Ft.")]);
    const { api, conversation } = conversationWithClaude([blocked, message([thinking("sig-2"), text("Megnézem az árat.")])]);

    await conversation.customerSays("Mennyibe kerül egy konnektor?");

    const messages = api.requests[1]?.messages ?? [];
    expect(NO_NEW_CUSTOMER_MESSAGE).toBe("[No new message from the Customer. This line is from the system.]");
    expect(messages).toEqual([
      { role: "user", content: "Mennyibe kerül egy konnektor?" },
      { role: "assistant", content: blocked.content },
      { role: "user", content: NO_NEW_CUSTOMER_MESSAGE },
      { role: "system", content: expect.stringMatching(/^Your last message was not sent/) },
    ]);
    expect(JSON.stringify(messages)).not.toContain("system-reminder");
  });

  it("keeps the fixed turn and the note in place on the next request, followed by the next assistant turn", async () => {
    const blocked = message([thinking("sig-1"), text("A konnektor 22 000 Ft.")]);
    const rewritten = message([thinking("sig-2"), toolUse("toolu_1", "list_services", {})]);
    const { api, conversation } = conversationWithClaude([blocked, rewritten, message([text("A konnektor 18 000 Ft.")])]);

    await conversation.customerSays("Mennyibe kerül egy konnektor?");

    const messages = api.requests[2]?.messages ?? [];
    expect(messages.map((entry) => entry.role)).toEqual(["user", "assistant", "user", "system", "assistant", "user"]);
    expect(messages.slice(0, 4)).toEqual(api.requests[1]?.messages);
  });

  it("refuses, without a request, a history in which a system message would be followed by anything but an assistant turn", async () => {
    const api = fakeMessagesApi([]);
    const model = claudeModel({ api, model: "claude-opus-5-5", meter: createMeter(), gate: openGate });

    const call = model.next({
      instructions: "x",
      tools: toolDescriptions,
      history: [
        { kind: "customer_message", text: "Szia" },
        { kind: "system_note", text: "Answer the Customer." },
        { kind: "customer_message", text: "Halló?" },
      ],
    });

    await expect(call).rejects.toMatchObject({ kind: "history_not_sendable", reason: "unusable_reply" });
    expect(api.requests).toEqual([]);
  });

  it("refuses a history whose Agent turn is not a reply this model gave", async () => {
    const api = fakeMessagesApi([]);
    const model = claudeModel({ api, model: "claude-opus-5-5", meter: createMeter(), gate: openGate });

    const call = model.next({
      instructions: "x",
      tools: toolDescriptions,
      history: [
        { kind: "customer_message", text: "Szia" },
        { kind: "agent_turn", text: "Jó napot!", toolCalls: [] },
        { kind: "customer_message", text: "Halló?" },
      ],
    });

    await expect(call).rejects.toMatchObject({ kind: "history_not_sendable", reason: "unusable_reply" });
  });
});

describe("Claude-backed Model: per-model settings", () => {
  it.each([
    ["claude-opus-5-5", "medium"],
    ["claude-sonnet-5-5", "medium"],
    ["claude-haiku-5-5", "medium"],
  ] as const)("sends %s adaptive thinking with the history check set to error, and effort %s, explicitly", async (model, effort) => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")], { model })], { model });

    await conversation.customerSays("Jó napot!");

    expect(api.requests[0]).toMatchObject({
      model,
      thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "error" } },
      output_config: { effort },
      tool_choice: { type: "auto" },
    });
  });

  it("sends the effort the caller chose", async () => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")])], { effort: "high" });

    await conversation.customerSays("Jó napot!");

    expect(api.requests[0]?.output_config).toEqual({ effort: "high" });
  });

  it.each(["claude-opus-5-5", "claude-sonnet-5-5"] as const)("asks %s for the default server-side fallback only when told to", async (model) => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")], { model })], { model, fallback: true });

    await conversation.customerSays("Jó napot!");

    expect(api.requests[0]).toMatchObject({
      fallbacks: "default",
      betas: ["thinking-binding-controls-2026-08-01", "server-side-fallback-2026-07-01"],
    });
  });

  it("never sends a fallback for claude-haiku-5-5, which has none", async () => {
    const { api, conversation } = conversationWithClaude([message([text("Jó napot!")], { model: "claude-haiku-5-5" })], {
      model: "claude-haiku-5-5",
      fallback: true,
    });

    await conversation.customerSays("Jó napot!");

    expect(api.requests[0]).not.toHaveProperty("fallbacks");
    expect(api.requests[0]?.betas).toEqual(["thinking-binding-controls-2026-08-01"]);
  });
});

describe("Claude-backed Model: usage", () => {
  it("reports every response's input, output, cache read and cache write tokens to the meter, as the Agent's", async () => {
    const { meter, conversation } = conversationWithClaude([
      message([toolUse("toolu_1", "list_services", {})], {
        usage: usage({ input_tokens: 12, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 2_000 }),
      }),
      message([text("A konnektor 18 000 Ft.")], {
        usage: usage({ input_tokens: 3, output_tokens: 100, cache_read_input_tokens: 2_000, cache_creation_input_tokens: 150 }),
      }),
    ]);

    await conversation.customerSays("Mennyibe kerül egy konnektor?");

    expect(meter.totals().byRole.agent).toEqual({
      calls: 2,
      inputTokens: 15,
      outputTokens: 400,
      cacheReadTokens: 2_000,
      cacheWriteTokens: 2_150,
      usd: expect.closeTo((15 * 4 + 400 * 20 + 2_000 * 0.2 + 2_150 * 5) / 1_000_000, 12),
    });
  });

  it("with a fallback, meters each attempt at its own model and counts the reply as fallback-served", async () => {
    const attempt = (type: "message" | "fallback_message", model: string, output: number) => ({
      type,
      model,
      input_tokens: 10,
      output_tokens: output,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_creation: null,
    });
    const switchPoint: BetaFallbackBlock = {
      type: "fallback",
      from: { model: "claude-opus-5-5" },
      to: { model: "claude-opus-5" },
      trigger: { type: "refusal", category: "cyber" },
    };
    const served = message([switchPoint, text("Jó napot!")], {
      model: "claude-opus-5",
      usage: usage({ iterations: [attempt("message", "claude-opus-5-5", 0), attempt("fallback_message", "claude-opus-5", 50)] }),
    });
    const { meter, conversation } = conversationWithClaude([served], { fallback: true });

    const sent = await conversation.customerSays("Jó napot!");

    expect(sent).toEqual([{ kind: "agent_message", text: "Jó napot!" }]);
    expect(Object.keys(meter.totals().byModel)).toEqual(["claude-opus-5-5", "claude-opus-5"]);
    expect(meter.totals().byModel["claude-opus-5"]?.outputTokens).toBe(50);
    expect(meter.totals().fallbackServed.agent).toBe(1);
  });
});

describe("Claude-backed Model: responses the loop cannot use", () => {
  async function failureOf(answer: CannedAnswer, options: Partial<ClaudeModelOptions> = {}) {
    const api = fakeMessagesApi([answer]);
    const meter = createMeter();
    const model = claudeModel({ api, model: "claude-opus-5-5", meter, gate: openGate, ...options });
    const error = await model
      .next({ instructions: "x", tools: toolDescriptions, history: [{ kind: "customer_message", text: "Szia" }] })
      .then(
        () => undefined,
        (caught: unknown) => caught,
      );
    return { error, meter };
  }

  it("turns a refusal into a ClaudeCallError with kind refusal and the neutral reason refused, and still meters it", async () => {
    const { error, meter } = await failureOf(
      message([], {
        stopReason: "refusal",
        stopDetails: {
          type: "refusal",
          category: "cyber",
          explanation: null,
          fallback_credit_token: null,
          fallback_has_prefill_claim: null,
          recommended_model: null,
        },
      }),
    );

    expect(error).toBeInstanceOf(ClaudeCallError);
    expect(error).toMatchObject({ kind: "refusal", reason: "refused", refusalCategory: "cyber" });
    expect(meter.totals().byRole.agent.calls).toBe(1);
  });

  it.each([
    ["max_tokens", "max_tokens", "cut_off"],
    ["model_context_window_exceeded", "context_window_exceeded", "cut_off"],
    ["pause_turn", "unexpected_stop", "unusable_reply"],
  ] as const)("turns stop reason %s into kind %s, reason %s", async (stopReason, kind, reason) => {
    const { error } = await failureOf(message([text("Jó nap")], { stopReason }));

    expect(error).toMatchObject({ kind, reason });
  });

  it.each([
    ["a rate limit after the SDK retries", new RateLimitError(429, undefined, "rate limited", new Headers()), "rate_limited", "unavailable"],
    ["an overload", new OverloadedError(529, undefined, "overloaded", new Headers()), "server_error", "unavailable"],
    ["a server error", new InternalServerError(500, undefined, "boom", new Headers()), "server_error", "unavailable"],
    ["a lost connection", new APIConnectionError({ message: "socket hang up" }), "connection", "unavailable"],
    ["a timeout", new APIConnectionTimeoutError(), "connection", "unavailable"],
    ["a bad request", new BadRequestError(400, undefined, "invalid signature", new Headers()), "bad_request", "request_rejected"],
    ["missing credentials", new AuthenticationError(401, undefined, "no key", new Headers()), "authentication", "request_rejected"],
    ["a forbidden model", new PermissionDeniedError(403, undefined, "no", new Headers()), "permission", "request_rejected"],
    ["an unknown model", new NotFoundError(404, undefined, "model", new Headers()), "not_found", "request_rejected"],
  ])("turns %s into a typed ClaudeCallError", async (_case, sdkError, kind, reason) => {
    const { error } = await failureOf(sdkError);

    expect(error).toBeInstanceOf(ClaudeCallError);
    expect(error).toMatchObject({ kind, reason });
  });

  it("rejects a reply served by another model when no fallback was asked for", async () => {
    const { error } = await failureOf(message([text("Jó napot!")], { model: "claude-opus-5" }));

    expect(error).toMatchObject({ kind: "served_by_other_model", reason: "unusable_reply" });
  });

  it("rejects a Conversation whose instructions change between calls, which would edit the history", async () => {
    const api = fakeMessagesApi([message([text("Jó napot!")])]);
    const model = claudeModel({ api, model: "claude-opus-5-5", meter: createMeter(), gate: openGate });
    const history = [{ kind: "customer_message" as const, text: "Szia" }];
    await model.next({ instructions: "one", tools: toolDescriptions, history });

    const second = model.next({ instructions: "two", tools: toolDescriptions, history });

    await expect(second).rejects.toMatchObject({ kind: "history_not_sendable", reason: "unusable_reply" });
  });

  it("ends the Conversation with the handoff notice when the model fails, through the loop", async () => {
    const { conversation } = conversationWithClaude([new RateLimitError(429, undefined, "rate limited", new Headers())]);

    const sent = await conversation.customerSays("Jó napot!");

    expect(sent.map((entry) => entry.kind)).toEqual(["system_message"]);
    expect(conversation.trace().events.find((event) => event.type === "model_failed")).toMatchObject({ reason: "unavailable" });
  });
});

describe("Claude-backed Model: the spending cap", () => {
  it("makes no call once the Meter has reached the cap, and the Conversation lets the stop through instead of handing off", async () => {
    // The first reply costs exactly $1 on Claude Opus 5.5 (50 000 output tokens at $20); the cap is $1.
    const meter = createMeter();
    const { api, conversation, frontDesk } = conversationWithClaude(
      [message([thinking("sig-1"), toolUse("toolu_1", "list_services", {})], { usage: usage({ input_tokens: 0, output_tokens: 50_000 }) }), message([text("never sent")])],
      { meter, gate: createSpendingCap({ capUsd: 1, meter, inputAllowanceTokens: 100_000 }) },
    );

    await expect(conversation.customerSays("Mennyibe kerül egy konnektor?")).rejects.toBeInstanceOf(SpendingCapReached);

    expect(api.requests).toHaveLength(1);
    expect(frontDesk.handoffs()).toEqual([]);
    expect(conversation.trace().events.some((event) => event.type === "model_failed" || event.type === "handoff")).toBe(false);
    expect(meter.totalUsd()).toBe(1);
  });

  it("makes no first call whose request is larger than the input allowance, counting a byte as a token", async () => {
    const meter = createMeter();
    const { api, conversation } = conversationWithClaude([message([text("never sent")])], {
      meter,
      gate: createSpendingCap({ capUsd: 1, meter, inputAllowanceTokens: 1_000 }),
    });

    await expect(conversation.customerSays("Jó napot!")).rejects.toBeInstanceOf(InputAllowanceExceeded);
    expect(api.requests).toHaveLength(0);
  });

  it("makes no later call whose input may be larger than the allowance: the input the API reported last time, plus that reply, plus what is new", async () => {
    const meter = createMeter();
    const { api, conversation } = conversationWithClaude(
      [
        message([thinking("sig-1"), toolUse("toolu_1", "list_services", {})], { usage: usage({ input_tokens: 0, cache_creation_input_tokens: 39_000, output_tokens: 500 }) }),
        message([text("never sent")]),
      ],
      { meter, gate: createSpendingCap({ capUsd: 100, meter, inputAllowanceTokens: 40_000 }) },
    );

    await expect(conversation.customerSays("Mennyibe kerül egy konnektor?")).rejects.toBeInstanceOf(InputAllowanceExceeded);
    expect(api.requests).toHaveLength(1);
  });
});
