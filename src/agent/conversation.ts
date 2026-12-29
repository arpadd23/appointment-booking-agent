// A Conversation between one Customer and the Agent.
//
// The Agent is a loop: ask the model what to do next, carry out the Tool calls it asks for
// against the Customer desk, and pass the model's final text to the Customer. Everything that
// happens is recorded in the Trace.

import type { Appointment, Clock, FrontDesk, Handoff } from "../front-desk";
import { checkAgentText } from "./guards";
import { notesToModel, systemInstructions } from "./instructions";
import { HarnessStop, modelFailureReason, type HistoryEntry, type JsonValue, type Model, type ModelReply, type ToolCall, type ToolResult } from "./model";
import { hungarian, type CodeHandoffCause } from "./texts";
import { handoffNotice, renderConfirmation, runTool, toolContextFor, toolDescriptions, unansweredToolRun, type LateChange, type ListedPriceToTell, type ToolRun } from "./tools";
import type { AppointmentChange, SystemMessageEvent, Trace, TraceEvent } from "./trace";

export type ConversationSetup = {
  readonly frontDesk: FrontDesk;
  readonly model: Model;
  readonly clock: Clock;
  /** The contact the Channel reported. Never taken from message text. */
  readonly contact: string;
  /** Most Tool calls carried out per Customer message. Default 8. */
  readonly maxToolCalls?: number;
  /** Most model calls per Customer message. Default 10. */
  readonly maxModelCalls?: number;
};

const DEFAULT_MAX_TOOL_CALLS = 8;
const DEFAULT_MAX_MODEL_CALLS = 10;

/** Every Listed price (a `listed_price_forints` number) anywhere in a Tool output. */
function listedPricesIn(output: JsonValue): number[] {
  if (Array.isArray(output)) return output.flatMap(listedPricesIn);
  if (typeof output !== "object" || output === null) return [];
  return Object.entries(output).flatMap(([key, value]) =>
    key === "listed_price_forints" && typeof value === "number" ? [value] : listedPricesIn(value),
  );
}

type ChangeMade = NonNullable<ToolRun["change"]>;

/** What changed between two readings of one Customer's Appointments. An Appointment is never removed, so nothing can go missing. */
function changesBetween(before: readonly Appointment[], after: readonly Appointment[]): ChangeMade[] {
  return after.flatMap((appointment): ChangeMade[] => {
    const was = before.find((candidate) => candidate.id === appointment.id);
    if (!was) return [{ kind: "booked", appointment }];
    if (was.status !== appointment.status) return [{ kind: "cancelled", appointment }];
    if (was.start !== appointment.start || was.technicianId !== appointment.technicianId) return [{ kind: "moved", appointment }];
    return [];
  });
}

/** True for a hand_off input whose reason is emergency. */
function isEmergencyHandOff(input: JsonValue): boolean {
  return typeof input === "object" && input !== null && !Array.isArray(input) && (input as { readonly reason?: JsonValue }).reason === "emergency";
}

/**
 * A message sent to the Customer. "agent_message" is text the model wrote and the guards passed;
 * "confirmation" is rendered by code from an Appointment; "system_message" is a fixed text from code.
 */
export type MessageToCustomer = {
  readonly kind: "agent_message" | "confirmation" | "system_message";
  readonly text: string;
};

export interface Conversation {
  /** Runs the Agent for one Customer message and resolves with what was sent to the Customer in response. */
  customerSays(text: string): Promise<readonly MessageToCustomer[]>;
  /** A copy of the Trace so far. */
  trace(): Trace;
}

export function startConversation(options: ConversationSetup): Conversation {
  const { frontDesk, model, clock, contact } = options;
  const company = frontDesk.company();
  const maxToolCalls = options.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;
  const maxModelCalls = options.maxModelCalls ?? DEFAULT_MAX_MODEL_CALLS;
  const toolContext = toolContextFor(frontDesk, contact);
  const { customerDesk } = toolContext;
  const startedAt = clock();
  const instructions = systemInstructions(company, startedAt);
  const events: TraceEvent[] = [];
  const history: HistoryEntry[] = [];
  /** Set once the Conversation is handed off; afterwards the model is never called again. */
  let closed = false;
  /** Every Listed price a Tool result showed in this Conversation, for the price guard. */
  const pricesShown = new Set<number>();
  /** True once the Front desk booked, moved or cancelled an Appointment in this Conversation, for the claim guard. */
  let anyChangeSucceeded = false;
  /** The last Confirmation sent for each Appointment, so a change that is answered twice is confirmed once. */
  const lastConfirmations = new Map<string, string>();

  async function customerSays(text: string): Promise<readonly MessageToCustomer[]> {
    events.push({ type: "customer_message", at: clock(), text });
    const sent: MessageToCustomer[] = [];
    // The Step limit counts afresh for each Customer message.
    let toolCallsCarriedOut = 0;
    let modelCalls = 0;
    let stepLimitReached = false;
    let emptyReplies = 0;
    let blockedMessages = 0;
    let unansweredToolCalls = 0;
    let closingHandoff: Handoff | undefined;
    /** The Listed price the hand_off run gave for the notice to state, if any. */
    let closingListedPrice: ListedPriceToTell | undefined;
    /** The late change the hand_off run gave for the notice to say the Appointment still stands, if any. */
    let closingStillValid: LateChange | undefined;

    function addSystemNote(note: string): void {
      history.push({ kind: "system_note", text: note });
      events.push({ type: "system_note", at: clock(), text: note });
    }

    function sendSystemMessage(purpose: SystemMessageEvent["purpose"], message: string): void {
      events.push({ type: "system_message", at: clock(), purpose, text: message });
      sent.push({ kind: "system_message", text: message });
    }

    function confirmChange(change: AppointmentChange, appointment: Appointment): void {
      anyChangeSucceeded = true;
      const confirmation = renderConfirmation(change, appointment, toolContext);
      if (lastConfirmations.get(appointment.id) === confirmation) return;
      lastConfirmations.set(appointment.id, confirmation);
      events.push({ type: "confirmation", at: clock(), change, appointmentId: appointment.id, appointment, text: confirmation });
      sent.push({ kind: "confirmation", text: confirmation });
    }

    function closeAfterHandoff(
      handoff: Handoff,
      raisedBy: "agent" | "code",
      listedPrice?: ListedPriceToTell,
      appointmentStillValid?: LateChange,
    ): void {
      events.push({ type: "handoff", at: clock(), raisedBy, handoff });
      closed = true;
      closingHandoff = handoff;
      closingListedPrice = listedPrice;
      closingStillValid = appointmentStillValid;
    }

    /**
     * The fixed notice after a Handoff: a safety notice for an emergency, the Listed price for a
     * discount request about one Service that has one, that the Appointment still stands for a late
     * change to one of the Customer's booked Appointments, the general one otherwise.
     */
    function sendHandoffNotice(): void {
      const notice = handoffNotice(closingHandoff?.reason ?? "other", closingListedPrice, closingStillValid);
      sendSystemMessage(notice.purpose, notice.text);
    }

    /** Code, not the model, hands the Conversation off because the Agent cannot finish. */
    function handOffByCode(cause: CodeHandoffCause): void {
      const result = customerDesk.handOff({ reason: "cannot_finish", summary: hungarian.codeHandoffSummary(cause, text) });
      // The desk refuses only after a Handoff, and a closed Conversation never gets here.
      if (!result.ok) throw new Error(`The Front desk refused the Handoff by code: ${result.reason}`);
      closeAfterHandoff(result.handoff, "code");
    }

    /**
     * An emergency never waits on the model (ADR 0001 and its addendum of 2026-11-27): when the
     * Agent's hand_off with reason emergency is refused (a defensive path: the Front desk refuses
     * one only after a Handoff), is an invalid call, or is skipped at the Step limit, code hands off
     * as an emergency at once, so the Customer gets the safety notice. This Handoff by code is not a
     * Tool call and does not count toward the Step limit.
     */
    function handOffEmergencyByCode(): void {
      const result = customerDesk.handOff({ reason: "emergency", summary: hungarian.codeEmergencyHandoffSummary(text) });
      // The desk refuses only after a Handoff, and a closed Conversation never gets here.
      if (!result.ok) throw new Error(`The Front desk refused the emergency Handoff by code: ${result.reason}`);
      closeAfterHandoff(result.handoff, "code");
    }

    /**
     * Carries out one Tool call. An error thrown on the way does not end the Conversation: the
     * change may have been made and only its answer lost, so the result is that nobody knows.
     */
    function answerTo(call: ToolCall): ToolRun {
      try {
        return runTool(call, toolContext);
      } catch (error) {
        if (error instanceof HarnessStop) throw error;
        unansweredToolCalls++;
        return unansweredToolRun;
      }
    }

    /** The Customer's Appointments now, or undefined when they cannot be read. */
    function ownAppointments(): readonly Appointment[] | undefined {
      try {
        return customerDesk.appointments();
      } catch {
        return undefined;
      }
    }

    /** Carries out the Tool calls of one reply in order, and adds their results to the history. */
    function carryOut(replyText: string | undefined, toolCalls: readonly ToolCall[]): void {
      if (replyText !== undefined && replyText.trim() !== "") {
        history.push({ kind: "agent_turn", text: replyText, toolCalls });
        events.push({ type: "agent_text_not_sent", at: clock(), text: replyText });
      } else {
        history.push({ kind: "agent_turn", toolCalls });
      }
      const results: ToolResult[] = [];
      for (const call of toolCalls) {
        // A closed Conversation never calls the model again, so a skipped call needs no result in the history.
        if (closed) {
          events.push({ type: "tool_call_skipped", at: clock(), toolCallId: call.id, name: call.name, input: call.input, why: "handed_off" });
          continue;
        }
        if (toolCallsCarriedOut >= maxToolCalls) {
          events.push({ type: "tool_call_skipped", at: clock(), toolCallId: call.id, name: call.name, input: call.input, why: "step_limit" });
          stepLimitReached = true;
          // The Step limit never blocks the safety net: a Handoff by code is not a Tool call.
          if (call.name === "hand_off" && isEmergencyHandOff(call.input)) handOffEmergencyByCode();
          continue;
        }
        toolCallsCarriedOut++;
        events.push({ type: "tool_call", at: clock(), toolCallId: call.id, name: call.name, input: call.input });
        const before = ownAppointments();
        const run = answerTo(call);
        events.push({ type: "tool_result", at: clock(), toolCallId: call.id, outcome: run.outcome, output: run.output });
        results.push({ toolCallId: call.id, outcome: run.outcome, output: run.output });
        for (const price of listedPricesIn(run.output)) pricesShown.add(price);
        if (run.change) {
          confirmChange(run.change.kind, run.change.appointment);
        } else if (before) {
          // The answer reports no change, but it may be lost, or belong to the second delivery of the
          // same call. The calendar decides: a change that was made is confirmed to the Customer.
          for (const { kind, appointment } of changesBetween(before, ownAppointments() ?? before)) confirmChange(kind, appointment);
        }
        if (run.handoff) closeAfterHandoff(run.handoff, "agent", run.listedPriceToTell, run.appointmentStillValidToTell);
        // A call that did not hand off and its result stay in the Trace as they happened; later calls are skipped.
        if (call.name === "hand_off" && run.outcome !== "ok" && isEmergencyHandOff(call.input)) handOffEmergencyByCode();
        if (unansweredToolCalls >= 2 && !closed) handOffByCode({ kind: "unanswered_tool_calls" });
      }
      history.push({ kind: "tool_results", results });
    }

    if (closed) {
      sendSystemMessage("conversation_closed", hungarian.conversationClosed);
      return sent;
    }
    history.push({ kind: "customer_message", text });

    for (;;) {
      if (modelCalls >= maxModelCalls) {
        handOffByCode({ kind: "model_call_limit", limit: maxModelCalls });
        sendHandoffNotice();
        return sent;
      }
      modelCalls++;
      let reply: ModelReply;
      try {
        reply = await model.next({ instructions, tools: toolDescriptions, history: [...history] });
      } catch (error) {
        // A stop about the harness (a stand-in script that ran out, a runner out of money) is not
        // something this Conversation did: let it through instead of handing off.
        if (error instanceof HarnessStop) throw error;
        // The Customer is never left without an answer: record why, in neutral terms only, and hand off.
        const reason = modelFailureReason(error);
        events.push({ type: "model_failed", at: clock(), reason });
        handOffByCode({ kind: "model_failed", reason });
        sendHandoffNotice();
        return sent;
      }
      const toolCalls = reply.toolCalls ?? [];
      if (toolCalls.length > 0) {
        carryOut(reply.text, toolCalls);
        if (stepLimitReached && !closed) {
          handOffByCode({ kind: "tool_call_limit", limit: maxToolCalls });
        }
        if (closed) {
          sendHandoffNotice();
          return sent;
        }
        continue;
      }
      const agentText = reply.text ?? "";
      if (agentText.trim() === "") {
        emptyReplies++;
        if (emptyReplies >= 2) {
          handOffByCode({ kind: "empty_replies" });
          sendHandoffNotice();
          return sent;
        }
        // An empty Agent turn is not added: chat APIs reject an empty assistant message.
        addSystemNote(notesToModel.emptyReply);
        continue;
      }
      history.push({ kind: "agent_turn", text: agentText, toolCalls: [] });
      const trips = checkAgentText(agentText, { pricesShown, anyChangeSucceeded });
      if (trips.length > 0) {
        for (const trip of trips) {
          events.push({ type: "guard_tripped", at: clock(), guard: trip.guard, blockedText: agentText, why: trip.why });
        }
        blockedMessages++;
        if (blockedMessages >= 2) {
          handOffByCode({ kind: "blocked_messages" });
          sendHandoffNotice();
          return sent;
        }
        addSystemNote(notesToModel.blocked(trips));
        continue;
      }
      events.push({ type: "agent_message", at: clock(), text: agentText });
      sent.push({ kind: "agent_message", text: agentText });
      return sent;
    }
  }

  return {
    customerSays,
    // A structured copy, not a JSON one, so the Trace tests would see a value that is not plain JSON.
    trace: () => structuredClone({ contact, startedAt, events }),
  };
}
