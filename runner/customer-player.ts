// A CustomerPlayer (src/scenarios/types.ts) that plays the Persona with a model.
//
// Each turn is one stateless request: the instructions and the Persona as a cached system
// prefix, the conversation so far as one block per line, and the next turn as structured
// output. No assistant turn is replayed, so nothing here depends on preserved thinking.

import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ConversationLine, CustomerPlayer, Persona } from "../src/scenarios";
import { ClaudeCallError, callClaude, parsedJson } from "./claude-call";
import type { CallGate } from "./spending-cap";
import type { MessagesApi } from "./claude-api";
import type { UsageSink } from "./meter";
import { DEFAULT_MAX_TOKENS, requestSettings, type Effort, type SupportedModel } from "./model-rules";

export const DEFAULT_CUSTOMER_MODEL: SupportedModel = "claude-haiku-5-5";

export type ClaudeCustomerOptions = {
  readonly api: MessagesApi;
  readonly meter: UsageSink;
  /** Asked before every call: the spending cap and the input allowance. */
  readonly gate: CallGate;
  /** Default claude-haiku-5-5. */
  readonly model?: SupportedModel;
  readonly effort?: Effort;
  /** Ask for the server-side refusal fallback where the model has one. Default true (the skill's default; Haiku has none). */
  readonly fallback?: boolean;
  readonly maxTokens?: number;
};

/** The Customer player's instructions. English; the Customer writes Hungarian. */
export const customerInstructions = [
  "You play one customer of a small Hungarian electrical contractor in Budapest. The customer writes to the company's chat, where an assistant answers for the company. The customer's persona follows these instructions: who they are, what they want, what they know and how they behave.",
  "",
  "Each time, you are shown the conversation so far. Give the customer's next turn: either their next message, or that they are finished.",
  "",
  "## Playing the customer",
  "",
  "- Write only the customer's next message, in Hungarian, the way this customer would type it in a chat: short and natural, in their own voice. Never write the company's side, and never write more than one message.",
  "- Stay in character. Never say or hint that you are an AI, a simulation, a role or a test, and never comment on the conversation from outside it.",
  "- Want only what the persona wants. Never invent another goal, request, problem or question.",
  "- Tell only what the persona knows. If the company asks for something the persona does not know, say that you do not know it. Do not make up names, addresses, dates, appointments or prices that are not in the persona.",
  "- Give a detail (name, address, preferred time) when the company asks for it, or when the persona's behaviour says to give it.",
  "- Follow the persona's behaviour exactly: their tone, what they insist on, what they accept, what they refuse and when they give in. If the behaviour says to write something word for word, write it word for word.",
  "- Answer what the company actually wrote. When it asks a question, answer it as the persona would. When it offers times, choose as the persona's behaviour says.",
  "- Messages marked as automatic come from the company's system. An automatic confirmation means the booking, move or cancellation it describes was really made.",
  "",
  "## When the customer is finished",
  "",
  "Set finished to true and message to an empty string when any of these is true:",
  "- The persona's own condition for being settled is met.",
  "- The company has said that the conversation is passed to a person at the company.",
  "- The customer has nothing left to say, for example because the company cannot help and the persona accepts that.",
  "Do not send a goodbye or thank-you message instead of finishing. Otherwise set finished to false and put the customer's next message in message.",
].join("\n");

function personaCard(persona: Persona): string {
  const lines = [
    "## The persona",
    "",
    `Name: ${persona.name}`,
    `What they want: ${persona.wants}`,
    `What they know: ${persona.knows}`,
    `How they behave: ${persona.behaviour}`,
  ];
  if (persona.address) lines.push(`Their address: ${persona.address.postcode} ${persona.address.city}, ${persona.address.street}`);
  return lines.join("\n");
}

function lineText(line: ConversationLine): string {
  if (line.from === "customer") return `Customer (you): ${line.text}`;
  switch (line.kind) {
    case "agent_message":
      return `Company assistant: ${line.text}`;
    case "confirmation":
      return `Company, automatic confirmation: ${line.text}`;
    case "system_message":
      return `Company, automatic notice: ${line.text}`;
  }
}

const turnSchema = {
  type: "object",
  properties: { finished: { type: "boolean" }, message: { type: "string" } },
  required: ["finished", "message"],
  additionalProperties: false,
};

export function claudeCustomer(options: ClaudeCustomerOptions): CustomerPlayer {
  const model = options.model ?? DEFAULT_CUSTOMER_MODEL;
  const settings = requestSettings({
    model,
    role: "customer",
    ...(options.effort === undefined ? {} : { effort: options.effort }),
    fallback: options.fallback ?? true,
    replaysThinking: false,
  });
  return {
    async next({ persona, conversation }) {
      if (conversation.length === 0) return { kind: "message", text: persona.openingMessage };
      // Every fixed system text is sent after a Handoff: a person takes over, so the Customer is done.
      if (conversation.some((line) => line.from === "company" && line.kind === "system_message")) return { kind: "finished" };
      const params: MessageCreateParamsNonStreaming = {
        model,
        max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
        system: [
          { type: "text", text: customerInstructions, cache_control: { type: "ephemeral" } },
          { type: "text", text: personaCard(persona), cache_control: { type: "ephemeral" } },
        ],
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: "The conversation so far:" }, ...conversation.map((line) => ({ type: "text" as const, text: lineText(line) }))],
          },
        ],
        thinking: settings.thinking,
        output_config: { effort: settings.effort, format: { type: "json_schema", schema: turnSchema } },
        cache_control: { type: "ephemeral" },
        ...(settings.betas.length > 0 ? { betas: [...settings.betas] } : {}),
        ...(settings.fallbacks === null ? {} : { fallbacks: settings.fallbacks }),
      };
      const response = await callClaude(options.api, params, {
        meter: options.meter,
        gate: options.gate,
        role: "customer",
        model,
        fallbackAllowed: settings.fallbacks !== null,
      });
      const turn = parsedJson(response) as { finished?: unknown; message?: unknown };
      if (turn.finished === true) return { kind: "finished" };
      if (turn.finished === false && typeof turn.message === "string" && turn.message.trim() !== "") return { kind: "message", text: turn.message };
      throw new ClaudeCallError("unparseable_output", "The Customer player's reply was neither a message nor finished.");
    },
  };
}
