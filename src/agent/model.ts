// The model behind a provider-neutral interface: given the Conversation so far, what next?
//
// The history keeps the order a chat API needs: an Agent turn with Tool calls is always
// directly followed by the results of those Tool calls, matched by id.

/** Plain JSON data, so Tool inputs and outputs survive a round trip through JSON. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** The model asking for one Tool. `id` matches the call to its result. */
export type ToolCall = {
  readonly id: string;
  readonly name: string;
  readonly input: JsonValue;
};

/** What the model answers: optional text and zero or more Tool calls. */
export type ModelReply = {
  readonly text?: string;
  readonly toolCalls?: readonly ToolCall[];
};

/**
 * How a Tool call turned out. "refusal" is a Front desk Refusal, passed on with its reason and
 * message; "invalid_call" is an unknown Tool name or an input of the wrong shape.
 */
export type ToolCallOutcome = "ok" | "refusal" | "invalid_call";

export type ToolResult = {
  readonly toolCallId: string;
  readonly outcome: ToolCallOutcome;
  readonly output: JsonValue;
};

/** One entry of the Conversation as the model sees it. */
export type HistoryEntry =
  | { readonly kind: "customer_message"; readonly text: string }
  | { readonly kind: "agent_turn"; readonly text?: string; readonly toolCalls: readonly ToolCall[] }
  /** Always directly after the Agent turn whose Tool calls it answers, one result per call, in call order. */
  | { readonly kind: "tool_results"; readonly results: readonly ToolResult[] }
  /** A note from the system to the model, e.g. why its last message was not sent. Never shown to the Customer. */
  | { readonly kind: "system_note"; readonly text: string };

/**
 * The input shape of a Tool, as a plain data structure (a small subset of JSON Schema) that a
 * later adapter can hand to a model API as it is.
 */
export type InputShape = {
  readonly type: "object";
  readonly properties: { readonly [name: string]: FieldShape };
  readonly required: readonly string[];
};

export type FieldShape =
  | { readonly type: "string"; readonly description: string; readonly enum?: readonly string[] }
  | ({ readonly description: string } & InputShape);

/** A Tool as it is described to the model. */
export type ToolDescription = {
  readonly name: string;
  /** English, written for a language model. */
  readonly description: string;
  readonly inputShape: InputShape;
};

export type ModelInput = {
  /** The system instructions, in English. */
  readonly instructions: string;
  readonly tools: readonly ToolDescription[];
  /** The Conversation so far, oldest first. */
  readonly history: readonly HistoryEntry[];
};

export interface Model {
  next(input: ModelInput): Promise<ModelReply>;
}

/** One step of a script: a fixed reply, or a function that builds the reply from what the model was shown. */
export type ScriptStep = ModelReply | ((input: ModelInput) => ModelReply);

/** A stand-in for the model that plays a script and records every input it was given. */
export interface ScriptedModel extends Model {
  /** Every input the model was called with, in order. */
  readonly inputs: readonly ModelInput[];
}

/** A stand-in for the model for tests: returns the script's replies in order. Running out of script throws. */
export function scriptedModel(script: readonly ScriptStep[]): ScriptedModel {
  const inputs: ModelInput[] = [];
  return {
    inputs,
    async next(input) {
      inputs.push(input);
      const step = script[inputs.length - 1];
      if (step === undefined) {
        throw new Error(
          `The scripted model ran out of script: it was called for reply ${inputs.length}, but the script has only ${script.length}.`,
        );
      }
      return typeof step === "function" ? step(input) : step;
    },
  };
}
