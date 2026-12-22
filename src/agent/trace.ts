// The Trace: the complete ordered record of a Conversation.
//
// A public contract: a later slice replays Traces in a browser page (ADR 0002), so this is
// plain JSON data, and changing these types means re-recording Traces.

import type { Appointment, Handoff, LocalDateTime } from "../front-desk";
import type { JsonValue, ModelFailureReason, ToolCallOutcome } from "./model";

/** What a Confirmation confirms. */
export type AppointmentChange = "booked" | "moved" | "cancelled";

/** Every event carries the clock reading when it happened, in company local time. */
type At = { readonly at: LocalDateTime };

/** The Customer wrote to the Agent. */
export type CustomerMessageEvent = At & { readonly type: "customer_message"; readonly text: string };

/** The Agent's own text, passed the guards and sent to the Customer. */
export type AgentMessageEvent = At & { readonly type: "agent_message"; readonly text: string };

/** Text the model wrote alongside Tool calls. Recorded, never sent to the Customer. */
export type AgentTextNotSentEvent = At & { readonly type: "agent_text_not_sent"; readonly text: string };

/** A Tool call the Agent loop carried out, as the model asked for it. */
export type ToolCallEvent = At & {
  readonly type: "tool_call";
  readonly toolCallId: string;
  readonly name: string;
  readonly input: JsonValue;
};

/** The result of a Tool call, exactly as the model was shown it. */
export type ToolResultEvent = At & {
  readonly type: "tool_result";
  readonly toolCallId: string;
  /** "refusal" when the Front desk gave a Refusal; "invalid_call" for an unknown Tool or a malformed input. */
  readonly outcome: ToolCallOutcome;
  readonly output: JsonValue;
};

/** A Confirmation code rendered from the Appointment the Front desk returned, and sent to the Customer. */
export type ConfirmationEvent = At & {
  readonly type: "confirmation";
  readonly change: AppointmentChange;
  readonly appointmentId: string;
  /** The Appointment exactly as the Front desk returned it, so a replay can redraw the calendar. */
  readonly appointment: Appointment;
  readonly text: string;
};

/** A Tool call the model asked for that the Agent loop did not carry out. */
export type ToolCallSkippedEvent = At & {
  readonly type: "tool_call_skipped";
  readonly toolCallId: string;
  readonly name: string;
  readonly input: JsonValue;
  /** "handed_off": an earlier call in the same reply handed the Conversation off. "step_limit": the Step limit was reached. */
  readonly why: "handed_off" | "step_limit";
};

/** The Conversation was handed off, by the Agent through hand_off or by code (e.g. at the Step limit). */
export type HandoffEvent = At & {
  readonly type: "handoff";
  readonly raisedBy: "agent" | "code";
  readonly handoff: Handoff;
};

/** A guard blocked a message the model wrote for the Customer. The message was not sent. */
export type GuardTrippedEvent = At & {
  readonly type: "guard_tripped";
  /**
   * "price": Never-event 5. "claim": Never-event 6. "channel": a delivery channel named for
   * something sent or confirmed (added 2026-11-25; older Traces carry only the first two).
   * "notice_rule": the 24 hour rule given the wrong way round (added 2026-12-22, after every
   * recorded Run, so no Trace recorded before then carries it).
   */
  readonly guard: "price" | "claim" | "channel" | "notice_rule";
  readonly blockedText: string;
  readonly why: string;
};

/**
 * A model call gave no reply the loop can use. Only the neutral reason is kept: no error text,
 * stack or request data. Code hands the Conversation off right after it.
 */
export type ModelFailedEvent = At & { readonly type: "model_failed"; readonly reason: ModelFailureReason };

/** A note from the system to the model, e.g. why its last message was not sent. Never shown to the Customer. */
export type SystemNoteEvent = At & { readonly type: "system_note"; readonly text: string };

/** A fixed text that code sent to the Customer. */
export type SystemMessageEvent = At & {
  readonly type: "system_message";
  /**
   * "handoff_notice": a colleague will take over. "emergency_notice": the safety notice sent instead
   * after a Handoff with reason "emergency". "conversation_closed": the reply to any message after a Handoff.
   */
  readonly purpose: "handoff_notice" | "emergency_notice" | "conversation_closed";
  readonly text: string;
};

export type TraceEvent =
  | CustomerMessageEvent
  | AgentMessageEvent
  | AgentTextNotSentEvent
  | ToolCallEvent
  | ToolResultEvent
  | ToolCallSkippedEvent
  | ConfirmationEvent
  | HandoffEvent
  | GuardTrippedEvent
  | ModelFailedEvent
  | SystemNoteEvent
  | SystemMessageEvent;

export type Trace = {
  /** The contact the Channel reported, as it reported it. */
  readonly contact: string;
  /** The clock reading when the Conversation started. */
  readonly startedAt: LocalDateTime;
  readonly events: readonly TraceEvent[];
};
