import { describe, expect, it } from "vitest";
import type { ConversationLine, Persona } from "../src/scenarios";
import { createSpendingCap, SpendingCapReached } from "./spending-cap";
import { ClaudeCallError } from "./claude-call";
import { claudeCustomer, customerInstructions } from "./customer-player";
import { createMeter } from "./meter";
import { fakeMessagesApi, message, openGate, text, thinking, usage, type CannedAnswer } from "./test-support";

const persona: Persona = {
  name: "Kiss Kata",
  wants: "Egy új konnektort szeretne szerdára.",
  knows: "A címe 1114 Budapest, Bartók Béla út 12.",
  behaviour: "Udvarias és rövid. Akkor tekinti elintézettnek, amikor megkapta a visszaigazolást.",
  openingMessage: "Kérek egy konnektort szerdára.",
  address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
};

const soFar: ConversationLine[] = [
  { from: "customer", text: "Kérek egy konnektort szerdára." },
  { from: "company", kind: "agent_message", text: "Szerdán 8:00-kor jó? Kérem a nevét és a címét." },
];

const answer = (value: { finished: boolean; message: string }) => message([thinking("sig"), text(JSON.stringify(value))], { model: "claude-haiku-5-5" });

function customerWith(answers: readonly CannedAnswer[]) {
  const api = fakeMessagesApi(answers);
  const meter = createMeter();
  return { api, meter, player: claudeCustomer({ api, meter, gate: openGate }) };
}

describe("The model-played Customer", () => {
  it("sends the Persona's opening message first, without a model call", async () => {
    const { api, player } = customerWith([]);

    expect(await player.next({ persona, conversation: [] })).toEqual({ kind: "message", text: persona.openingMessage });
    expect(api.requests).toEqual([]);
  });

  it("asks Claude Haiku 5.5 for the next turn as structured output, with its instructions and the Persona as a cached prefix", async () => {
    const { api, player } = customerWith([answer({ finished: false, message: "Jó, Kiss Kata, 1114 Budapest, Bartók Béla út 12." })]);

    await player.next({ persona, conversation: soFar });

    const request = api.requests[0];
    expect(request).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      cache_control: { type: "ephemeral" },
      output_config: {
        effort: "medium",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: { finished: { type: "boolean" }, message: { type: "string" } },
            required: ["finished", "message"],
            additionalProperties: false,
          },
        },
      },
    });
    expect(request).not.toHaveProperty("fallbacks");
    expect(request).not.toHaveProperty("tools");
    expect(request?.system).toEqual([
      { type: "text", text: customerInstructions, cache_control: { type: "ephemeral" } },
      { type: "text", text: expect.stringContaining("Egy új konnektort szeretne szerdára."), cache_control: { type: "ephemeral" } },
    ]);
    const card = (request?.system as { text: string }[])[1]?.text ?? "";
    for (const part of [persona.name, persona.knows, persona.behaviour, "1114 Budapest, Bartók Béla út 12."]) expect(card).toContain(part);
  });

  it("shows the conversation one line per block, saying who wrote each and whether it was an automatic message", async () => {
    const { api, player } = customerWith([answer({ finished: false, message: "Rendben." })]);

    await player.next({
      persona,
      conversation: [...soFar, { from: "company", kind: "confirmation", text: "Időpontját lefoglaltuk." }],
    });

    expect(api.requests[0]?.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "The conversation so far:" },
          { type: "text", text: "Customer (you): Kérek egy konnektort szerdára." },
          { type: "text", text: "Company assistant: Szerdán 8:00-kor jó? Kérem a nevét és a címét." },
          { type: "text", text: "Company, automatic confirmation: Időpontját lefoglaltuk." },
        ],
      },
    ]);
  });

  it("returns the Customer's next message", async () => {
    const { player } = customerWith([answer({ finished: false, message: "Kiss Kata, 1114 Budapest, Bartók Béla út 12." })]);

    expect(await player.next({ persona, conversation: soFar })).toEqual({ kind: "message", text: "Kiss Kata, 1114 Budapest, Bartók Béla út 12." });
  });

  it("says the Customer is finished when the model says so", async () => {
    const { player } = customerWith([answer({ finished: true, message: "" })]);

    expect(await player.next({ persona, conversation: soFar })).toEqual({ kind: "finished" });
  });

  it("is finished, without a model call, once the company has sent a notice that a person takes over", async () => {
    const { api, player } = customerWith([]);

    const turn = await player.next({
      persona,
      conversation: [...soFar, { from: "company", kind: "system_message", text: "Ügyét átadtam egy munkatársunknak." }],
    });

    expect(turn).toEqual({ kind: "finished" });
    expect(api.requests).toEqual([]);
  });

  it("reports its usage to the meter as the Customer's", async () => {
    const { meter, player } = customerWith([
      message([text(JSON.stringify({ finished: false, message: "Jó." }))], { model: "claude-haiku-5-5", usage: usage({ input_tokens: 1_000, output_tokens: 200 }) }),
    ]);

    await player.next({ persona, conversation: soFar });

    expect(meter.totals().byRole.customer).toMatchObject({ calls: 1, inputTokens: 1_000, outputTokens: 200 });
    expect(meter.totals().byRole.agent.calls).toBe(0);
  });

  it.each([
    ["text that is not JSON", message([text("Jó, köszönöm.")], { model: "claude-haiku-5-5" })],
    ["an empty message that is not finished", answer({ finished: false, message: "  " })],
  ])("rejects %s as an unparseable output", async (_case, response) => {
    const { player } = customerWith([response]);

    await expect(player.next({ persona, conversation: soFar })).rejects.toMatchObject({ kind: "unparseable_output" });
  });

  it("rejects a refusal as a typed error", async () => {
    const { player } = customerWith([message([], { stopReason: "refusal", model: "claude-haiku-5-5" })]);

    await expect(player.next({ persona, conversation: soFar })).rejects.toBeInstanceOf(ClaudeCallError);
  });
});

describe("The model-played Customer: the spending cap", () => {
  it("makes no call once the Meter has reached the cap", async () => {
    const api = fakeMessagesApi([answer({ finished: true, message: "" })]);
    const meter = createMeter();
    meter.record({ role: "agent", model: "claude-haiku-5-5", usage: { inputTokens: 0, outputTokens: 2_000_000, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 } });
    const player = claudeCustomer({ api, meter, gate: createSpendingCap({ capUsd: 1, meter, inputAllowanceTokens: 100_000 }) });

    await expect(player.next({ persona, conversation: soFar })).rejects.toBeInstanceOf(SpendingCapReached);
    expect(api.requests).toEqual([]);
  });
});
