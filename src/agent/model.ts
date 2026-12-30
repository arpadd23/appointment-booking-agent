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
 * message; "invalid_call" is an unknown Tool name or an input of the wrong shape; "no_answer" is a call
 * that threw or timed out, so whether it was carried out is unknown (added 2026-12-27; older Traces
 * carry only the first three).
 */
export type ToolCallOutcome = "ok" | "refusal" | "invalid_call" | "no_answer";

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
  /** Rejects with a ModelFailure when the model gave no reply the loop can use. */
  next(input: ModelInput): Promise<ModelReply>;
}

/**
 * Why a model call gave nothing the loop can use, in provider-neutral terms.
 * "refused": the model declined to answer. "cut_off": the reply stopped at the token limit.
 * "unavailable": the model could not be reached (overloaded, rate-limited, server or network
 * error) after retries. "request_rejected": the provider rejected the request itself (bad
 * request, credentials, permission, unknown model). "unusable_reply": a reply came back that
 * cannot be read (an unexpected stop, a model other than the one asked for, a history the
 * adapter cannot send). "unknown": anything thrown that is not a ModelFailure.
 */
export type ModelFailureReason = "refused" | "cut_off" | "unavailable" | "request_rejected" | "unusable_reply" | "unknown";

/** What a Model implementation throws when a call gives nothing usable. The reason is what the Trace records. */
export class ModelFailure extends Error {
  constructor(
    readonly reason: Exclude<ModelFailureReason, "unknown">,
    message: string,
  ) {
    super(message);
    this.name = "ModelFailure";
  }
}

/** The neutral reason for anything a Model threw. */
export function modelFailureReason(error: unknown): ModelFailureReason {
  return error instanceof ModelFailure ? error.reason : "unknown";
}

/** One step of a script: a fixed reply, or a function that builds the reply from what the model was shown. */
export type ScriptStep = ModelReply | ((input: ModelInput) => ModelReply);

/**
 * A stop that is about the harness running the Conversation, not about this Conversation: the
 * Agent loop rethrows it instead of recording a model failure and handing off, because a Handoff
 * would put in the Trace something the Agent's Conversation did not do. Every other error a Model
 * throws still becomes a Handoff raised by code.
 */
export class HarnessStop extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HarnessStop";
  }
}

/**
 * Thrown by the scripted stand-in when it is called after its script has run out. A programmer
 * error in a test or a stand-in script: the Agent loop lets it propagate instead of handing off.
 */
export class ScriptRanOut extends HarnessStop {
  constructor(message: string) {
    super(message);
    this.name = "ScriptRanOut";
  }
}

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
        throw new ScriptRanOut(
          `The scripted model ran out of script: it was called for reply ${inputs.length}, but the script has only ${script.length}.`,
        );
      }
      return typeof step === "function" ? step(input) : step;
    },
  };
}
