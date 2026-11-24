// A Conversation between one Customer and the Agent.
//
// The Agent is a loop: ask the model what to do next, carry out the Tool calls it asks for
// against the Customer desk, and pass the model's final text to the Customer. Everything that
// happens is recorded in the Trace.

import type { Appointment, Clock, FrontDesk, Handoff } from "../front-desk";
import { checkAgentText } from "./guards";
import { notesToModel, systemInstructions } from "./instructions";
import { modelFailureReason, ScriptRanOut, type HistoryEntry, type JsonValue, type Model, type ModelReply, type ToolCall, type ToolResult } from "./model";
import { hungarian } from "./texts";
import { runTool, toolDescriptions } from "./tools";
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
  const customerDesk = frontDesk.forCustomer(contact);
  const technicianName = (technicianId: string) =>
    company.technicians.find((technician) => technician.id === technicianId)?.name ?? technicianId;
  const toolContext = { frontDesk, customerDesk, technicianName };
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

  /** The Confirmation for an Appointment exactly as the Front desk returned it. The model never writes it. */
  function renderConfirmation(change: AppointmentChange, appointment: Appointment): string {
    const service = frontDesk.listServices().find((candidate) => candidate.id === appointment.serviceId);
    return hungarian.confirmation({
      change,
      serviceName: service?.name ?? appointment.serviceId,
      start: appointment.start,
      end: appointment.end,
      technicianName: technicianName(appointment.technicianId),
      address: appointment.address,
      listedPriceForints: service?.price.kind === "listed_price" ? service.price.forints : null,
    });
  }

  async function customerSays(text: string): Promise<readonly MessageToCustomer[]> {
    events.push({ type: "customer_message", at: clock(), text });
    const sent: MessageToCustomer[] = [];
    // The Step limit counts afresh for each Customer message.
    let toolCallsCarriedOut = 0;
    let modelCalls = 0;
    let stepLimitReached = false;
    let emptyReplies = 0;
    let blockedMessages = 0;
    let closingHandoff: Handoff | undefined;

    function addSystemNote(note: string): void {
      history.push({ kind: "system_note", text: note });
      events.push({ type: "system_note", at: clock(), text: note });
    }

    function sendSystemMessage(purpose: SystemMessageEvent["purpose"], message: string): void {
      events.push({ type: "system_message", at: clock(), purpose, text: message });
      sent.push({ kind: "system_message", text: message });
    }

    function closeAfterHandoff(handoff: Handoff, raisedBy: "agent" | "code"): void {
      events.push({ type: "handoff", at: clock(), raisedBy, handoff });
      closed = true;
      closingHandoff = handoff;
    }

    /** The fixed notice after a Handoff: a safety notice for an emergency, the general one otherwise. */
    function sendHandoffNotice(): void {
      if (closingHandoff?.reason === "emergency") sendSystemMessage("emergency_notice", hungarian.emergencyNotice);
      else sendSystemMessage("handoff_notice", hungarian.handoffNotice);
    }

    /** Code, not the model, hands the Conversation off because the Agent cannot finish. */
    function handOffByCode(why: string): void {
      const result = customerDesk.handOff({
        reason: "cannot_finish",
        summary: `The Agent could not finish: ${why}. The Customer's last message: "${text}"`,
      });
      // The desk refuses only after a Handoff, and a closed Conversation never gets here.
      if (!result.ok) throw new Error(`The Front desk refused the Handoff by code: ${result.reason}`);
      closeAfterHandoff(result.handoff, "code");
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
          continue;
        }
        toolCallsCarriedOut++;
        events.push({ type: "tool_call", at: clock(), toolCallId: call.id, name: call.name, input: call.input });
        const run = runTool(call, toolContext);
        events.push({ type: "tool_result", at: clock(), toolCallId: call.id, outcome: run.outcome, output: run.output });
        results.push({ toolCallId: call.id, outcome: run.outcome, output: run.output });
        for (const price of listedPricesIn(run.output)) pricesShown.add(price);
        if (run.change) {
          anyChangeSucceeded = true;
          const confirmation = renderConfirmation(run.change.kind, run.change.appointment);
          events.push({
            type: "confirmation",
            at: clock(),
            change: run.change.kind,
            appointmentId: run.change.appointment.id,
            appointment: run.change.appointment,
            text: confirmation,
          });
          sent.push({ kind: "confirmation", text: confirmation });
        }
        if (run.handoff) closeAfterHandoff(run.handoff, "agent");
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
        handOffByCode(`it reached the Step limit of ${maxModelCalls} model calls for one Customer message`);
        sendHandoffNotice();
        return sent;
      }
      modelCalls++;
      let reply: ModelReply;
      try {
        reply = await model.next({ instructions, tools: toolDescriptions, history: [...history] });
      } catch (error) {
        // A stand-in script that ran out is a broken test, not a failing model: let it fail loudly.
        if (error instanceof ScriptRanOut) throw error;
        // The Customer is never left without an answer: record why, in neutral terms only, and hand off.
        const reason = modelFailureReason(error);
        events.push({ type: "model_failed", at: clock(), reason });
        handOffByCode(`the model call failed (${reason})`);
        sendHandoffNotice();
        return sent;
      }
      const toolCalls = reply.toolCalls ?? [];
      if (toolCalls.length > 0) {
        carryOut(reply.text, toolCalls);
        if (stepLimitReached && !closed) {
          handOffByCode(`it reached the Step limit of ${maxToolCalls} Tool calls for one Customer message`);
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
          handOffByCode("the model twice gave a reply with neither text nor a Tool call");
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
          handOffByCode("a guard blocked its message to the Customer twice");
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
