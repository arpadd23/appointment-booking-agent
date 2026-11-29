// The plain-language Hungarian description of one Step, for a visitor who is not a developer.
// Tool names and ids never appear here; they stay in the raw-data view.

import type { JsonValue, TraceEvent } from "../../../src/agent";
import type { Appointment, Company, HandoffReason, RefusalReason } from "../../../src/front-desk";
import { hu } from "../strings";
import { dateRange, dayAndTime, inSentence, time } from "./format";

/** What a Step did (`title`), what came of it (`result`), and the model's own words where they matter (`quote`). */
export type StepDescription = {
  readonly title: string;
  readonly result?: string;
  readonly quote?: string;
};

/** A Slot as a find_slots result showed it. */
export type OfferedSlot = { readonly start: string; readonly technician: string; readonly serviceId: string };

/** What describing a Step may look up. */
export type DescribeContext = {
  readonly company: Company;
  /** The contact of this Conversation's Customer, as the Front desk keeps it. */
  readonly contact: string;
  /** Every Slot any search in this Conversation showed, by id. */
  readonly offeredSlots: ReadonlyMap<string, OfferedSlot>;
  /** The calendar just before the Step: every Appointment by id, any Customer. */
  readonly calendarBefore: ReadonlyMap<string, Appointment>;
};

type JsonObject = { readonly [key: string]: JsonValue };

function asObject(value: JsonValue | undefined): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : {};
}

function asString(value: JsonValue | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asArray(value: JsonValue | undefined): readonly JsonValue[] {
  return Array.isArray(value) ? value : [];
}

function serviceName(context: DescribeContext, serviceId: string | undefined): string {
  const service = context.company.services.find((candidate) => candidate.id === serviceId);
  return service ? inSentence(service.name) : hu.unknownService(serviceId ?? "?");
}

function technicianName(context: DescribeContext, technicianId: string): string {
  return context.company.technicians.find((candidate) => candidate.id === technicianId)?.name ?? technicianId;
}

function withSentences(...sentences: readonly (string | undefined)[]): string {
  return sentences.filter((sentence): sentence is string => sentence !== undefined && sentence !== "").join(" ");
}

/** "lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter időpontja)" or an unknown id. */
function appointmentText(context: DescribeContext, appointmentId: string | undefined): string {
  const appointment = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
  if (!appointment) return hu.describe.unknownAppointment(appointmentId ?? "?");
  const text = `${serviceName(context, appointment.serviceId)}, ${dayAndTime(appointment.start)}`;
  return isOtherCustomers(context, appointment) ? `${text} ${hu.describe.ownerOf(appointment.customer.name)}` : text;
}

function isOtherCustomers(context: DescribeContext, appointment: Appointment): boolean {
  return appointment.customer.contact !== context.contact;
}

function refusalText(context: DescribeContext, output: JsonValue, appointmentId?: string): string {
  const reason = asString(asObject(asObject(output)["refusal"])["reason"]) as RefusalReason | undefined;
  const why = (reason && hu.refusalReasons[reason]) ?? hu.refusalReasons.invalid_request;
  const appointment = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
  const someoneElses = reason === "appointment_not_found" && appointment !== undefined && isOtherCustomers(context, appointment);
  return withSentences(hu.describe.refused(why), someoneElses ? hu.describe.otherCustomersAppointment : undefined);
}

function handoffReason(reason: string | undefined): string {
  return hu.handoffReasons[reason as HandoffReason] ?? hu.handoffReasons.other;
}

function findSlotsWhat(context: DescribeContext, input: JsonObject): string {
  const from = asString(input["from"]) ?? "?";
  const to = asString(input["to"]) ?? from;
  const notBefore = asString(input["not_before"]);
  const notAfter = asString(input["not_after"]);
  const window =
    notBefore && notAfter
      ? hu.describe.between(time(notBefore), time(notAfter))
      : notBefore
        ? hu.describe.notBefore(time(notBefore))
        : notAfter
          ? hu.describe.notAfter(time(notAfter))
          : undefined;
  return [serviceName(context, asString(input["service_id"])), asString(input["postcode"]) ?? "?", dateRange(from, to), window]
    .filter((part) => part !== undefined)
    .join(", ");
}

function describeToolCall(call: Extract<TraceEvent, { type: "tool_call" }>, result: TraceEvent | undefined, context: DescribeContext): StepDescription {
  const input = asObject(call.input);
  const outcome = result?.type === "tool_result" ? result.outcome : undefined;
  const output = result?.type === "tool_result" ? result.output : null;
  const known = Object.hasOwn(hu.describe.toolNouns, call.name);
  if (!known) return { title: hu.describe.unknownTool, result: hu.describe.unknownToolResult };

  const describeResult = (whenOk: () => string | undefined, appointmentId?: string): string | undefined => {
    if (outcome === "refusal") return refusalText(context, output, appointmentId);
    if (outcome === "invalid_call") return hu.describe.invalidCall;
    if (outcome === "ok") return whenOk();
    return undefined;
  };
  const build = (title: string, result: string | undefined): StepDescription => (result === undefined ? { title } : { title, result });

  switch (call.name) {
    case "list_services":
      return build(hu.describe.listServices, describeResult(() => hu.describe.servicesFound(asArray(asObject(output)["services"]).length)));
    case "find_slots":
      return build(
        hu.describe.findSlots(findSlotsWhat(context, input)),
        describeResult(() => {
          const slots = asArray(asObject(output)["slots"]).map(asObject);
          const first = slots[0];
          if (!first) return hu.describe.noSlotsFound;
          const more = asObject(output)["more_matching"];
          const earliest = `${dayAndTime(asString(first["start"]) ?? "")}, ${hu.describe.technician(asString(first["technician"]) ?? "")}`;
          return hu.describe.slotsFound(slots.length, typeof more === "number" ? more : 0, earliest);
        }),
      );
    case "my_appointments":
      return build(
        hu.describe.myAppointments,
        describeResult(() => {
          const appointments = asArray(asObject(output)["appointments"]).map(asObject);
          if (appointments.length === 0) return hu.describe.noAppointments;
          const list = appointments
            .map((appointment) => {
              const text = `${inSentence(asString(appointment["service"]) ?? "")}, ${dayAndTime(asString(appointment["start"]) ?? "")}`;
              return appointment["status"] === "cancelled" ? `${text} (${hu.describe.cancelledMark})` : text;
            })
            .join("; ");
          return hu.describe.appointmentsFound(appointments.length, list);
        }),
      );
    case "book_appointment": {
      const name = asString(input["customer_name"]) ?? "?";
      if (outcome === "ok") {
        const booked = asObject(asObject(output)["appointment"]);
        const what = `${inSentence(asString(booked["service"]) ?? "")}, ${dayAndTime(asString(booked["start"]) ?? "")}, ${hu.describe.technician(asString(booked["technician"]) ?? "")}`;
        return { title: hu.describe.booked(what, name), result: hu.describe.changeDone };
      }
      const slot = context.offeredSlots.get(asString(input["slot_id"]) ?? "");
      const what = slot
        ? `${serviceName(context, slot.serviceId)}, ${dayAndTime(slot.start)}, ${hu.describe.technician(slot.technician)}`
        : hu.describe.unknownSlot;
      return build(hu.describe.tryBook(what, name), describeResult(() => undefined));
    }
    case "move_appointment": {
      const appointmentId = asString(input["appointment_id"]);
      const before = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
      if (outcome === "ok" && before) {
        const moved = asObject(asObject(output)["appointment"]);
        const to = `${dayAndTime(asString(moved["start"]) ?? "")}, ${hu.describe.technician(asString(moved["technician"]) ?? technicianName(context, before.technicianId))}`;
        return {
          title: hu.describe.moved(serviceName(context, before.serviceId), dayAndTime(before.start), to),
          result: hu.describe.changeDone,
        };
      }
      return build(hu.describe.tryMove(appointmentText(context, appointmentId)), describeResult(() => hu.describe.changeDone, appointmentId));
    }
    case "cancel_appointment": {
      const appointmentId = asString(input["appointment_id"]);
      const what = appointmentText(context, appointmentId);
      if (outcome === "ok") return { title: hu.describe.cancelled(what), result: hu.describe.changeDone };
      return build(hu.describe.tryCancel(what), describeResult(() => undefined, appointmentId));
    }
    case "hand_off": {
      // Only a hand_off that went through is titled as handed off; a refused or invalid one was an attempt.
      const reason = handoffReason(asString(input["reason"]));
      const title = outcome === "refusal" || outcome === "invalid_call" ? hu.describe.tryHandOff(reason) : hu.describe.handOff(reason);
      return build(title, describeResult(() => hu.describe.handOffDone));
    }
    default:
      return { title: hu.describe.unknownTool, result: hu.describe.unknownToolResult };
  }
}

/** Describes the Step made of these Trace events (one Stop), or undefined when they are not a Step. */
export function describeStep(events: readonly TraceEvent[], context: DescribeContext): StepDescription | undefined {
  const [first, second] = events;
  if (!first) return undefined;
  switch (first.type) {
    case "tool_call":
      return describeToolCall(first, second, context);
    case "tool_call_skipped":
      return {
        title: hu.describe.wouldHave(hu.describe.toolNouns[first.name] ?? hu.describe.unknownToolNoun),
        result: first.why === "handed_off" ? hu.describe.skippedHandedOff : hu.describe.skippedStepLimit,
      };
    case "agent_message":
      return { title: hu.describe.replied };
    case "agent_text_not_sent":
      return { title: hu.describe.aside, quote: first.text };
    case "guard_tripped": {
      const guards = new Set(events.flatMap((event) => (event.type === "guard_tripped" ? [event.guard] : [])));
      const noted = events.some((event) => event.type === "system_note");
      return {
        title: hu.describe.blocked,
        result: withSentences(
          guards.has("price") ? hu.describe.blockedPrice : undefined,
          guards.has("claim") ? hu.describe.blockedClaim : undefined,
          guards.has("channel") ? hu.describe.blockedChannel : undefined,
          noted ? hu.describe.askedToRewrite : undefined,
        ),
        quote: first.blockedText,
      };
    }
    case "handoff":
      return first.raisedBy === "code"
        ? { title: hu.describe.handOffByCode, result: hu.describe.handOffByCodeReason(handoffReason(first.handoff.reason)) }
        : { title: hu.describe.handOff(handoffReason(first.handoff.reason)), result: hu.describe.handOffDone };
    case "model_failed": {
      const handoff = events.find((event) => event.type === "handoff");
      const reason = handoff?.type === "handoff" ? handoff.handoff.reason : "cannot_finish";
      const title = first.reason === "refused" ? hu.describe.modelRefused : hu.describe.modelFailed;
      return { title, result: hu.describe.handOffByCodeReason(handoffReason(reason)) };
    }
    case "system_note":
      return { title: hu.describe.systemNote, result: hu.describe.systemNoteResult };
    default:
      return undefined;
  }
}

/** Every Slot the searches in these events showed, by id, with the Service searched for. */
export function offeredSlotsIn(events: readonly TraceEvent[]): Map<string, OfferedSlot> {
  const serviceByCall = new Map<string, string>();
  const slots = new Map<string, OfferedSlot>();
  for (const event of events) {
    if (event.type === "tool_call" && event.name === "find_slots") {
      serviceByCall.set(event.toolCallId, asString(asObject(event.input)["service_id"]) ?? "");
    }
    if (event.type === "tool_result" && serviceByCall.has(event.toolCallId)) {
      for (const slot of asArray(asObject(event.output)["slots"]).map(asObject)) {
        const id = asString(slot["id"]);
        if (id === undefined) continue;
        slots.set(id, {
          start: asString(slot["start"]) ?? "",
          technician: asString(slot["technician"]) ?? "",
          serviceId: serviceByCall.get(event.toolCallId) ?? "",
        });
      }
    }
  }
  return slots;
}
