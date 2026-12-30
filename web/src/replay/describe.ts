// The plain-language description of one Step, in the page's language, for a visitor who is not a developer.
// Tool names and ids never appear here; they stay in the raw-data view.

import type { JsonValue, TraceEvent } from "../../../src/agent";
import type { Appointment, Company, HandoffReason, RefusalReason } from "../../../src/front-desk";
import type { Strings } from "../strings";
import { dateRange, dayAndTime, inSentence, time } from "./format";
import { recordedServiceName, serviceName } from "./service-names";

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
  /** The page's texts, in the chosen language. */
  readonly strings: Strings;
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

function serviceText(context: DescribeContext, serviceId: string | undefined): string {
  return inSentence(serviceName(context.company.services, serviceId, context.strings));
}

/** The Service a Tool's output names; an output holds the Service's recorded name, not its id. */
function outputServiceText(context: DescribeContext, output: JsonObject): string {
  return inSentence(recordedServiceName(context.company.services, asString(output["service"]) ?? "", context.strings));
}

function technicianName(context: DescribeContext, technicianId: string): string {
  return context.company.technicians.find((candidate) => candidate.id === technicianId)?.name ?? technicianId;
}

function withSentences(...sentences: readonly (string | undefined)[]): string {
  return sentences.filter((sentence): sentence is string => sentence !== undefined && sentence !== "").join(" ");
}

/** "lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter időpontja)" or an unknown id. */
function appointmentText(context: DescribeContext, appointmentId: string | undefined): string {
  const { strings } = context;
  const appointment = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
  if (!appointment) return strings.describe.unknownAppointment(appointmentId ?? "?");
  const text = `${serviceText(context, appointment.serviceId)}, ${dayAndTime(appointment.start, strings)}`;
  return isOtherCustomers(context, appointment) ? `${text} ${strings.describe.ownerOf(appointment.customer.name)}` : text;
}

function isOtherCustomers(context: DescribeContext, appointment: Appointment): boolean {
  return appointment.customer.contact !== context.contact;
}

function refusalText(context: DescribeContext, output: JsonValue, appointmentId?: string): string {
  const { strings } = context;
  const reason = asString(asObject(asObject(output)["refusal"])["reason"]) as RefusalReason | undefined;
  const why = (reason && strings.refusalReasons[reason]) ?? strings.refusalReasons.invalid_request;
  const appointment = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
  const someoneElses = reason === "appointment_not_found" && appointment !== undefined && isOtherCustomers(context, appointment);
  return withSentences(strings.describe.refused(why), someoneElses ? strings.describe.otherCustomersAppointment : undefined);
}

function handoffReason(reason: string | undefined, strings: Strings): string {
  return strings.handoffReasons[reason as HandoffReason] ?? strings.handoffReasons.other;
}

function findSlotsWhat(context: DescribeContext, input: JsonObject): string {
  const { strings } = context;
  const from = asString(input["from"]) ?? "?";
  const to = asString(input["to"]) ?? from;
  const notBefore = asString(input["not_before"]);
  const notAfter = asString(input["not_after"]);
  const window =
    notBefore && notAfter
      ? strings.describe.between(time(notBefore), time(notAfter))
      : notBefore
        ? strings.describe.notBefore(time(notBefore))
        : notAfter
          ? strings.describe.notAfter(time(notAfter))
          : undefined;
  return [serviceText(context, asString(input["service_id"])), asString(input["postcode"]) ?? "?", dateRange(from, to, strings), window]
    .filter((part) => part !== undefined)
    .join(", ");
}

function describeToolCall(call: Extract<TraceEvent, { type: "tool_call" }>, result: TraceEvent | undefined, context: DescribeContext): StepDescription {
  const { strings } = context;
  const input = asObject(call.input);
  const outcome = result?.type === "tool_result" ? result.outcome : undefined;
  const output = result?.type === "tool_result" ? result.output : null;
  const known = Object.hasOwn(strings.describe.toolNouns, call.name);
  if (!known) return { title: strings.describe.unknownTool, result: strings.describe.unknownToolResult };

  const describeResult = (whenOk: () => string | undefined, appointmentId?: string): string | undefined => {
    if (outcome === "refusal") return refusalText(context, output, appointmentId);
    if (outcome === "invalid_call") return strings.describe.invalidCall;
    if (outcome === "ok") return whenOk();
    return undefined;
  };
  const build = (title: string, result: string | undefined): StepDescription => (result === undefined ? { title } : { title, result });

  switch (call.name) {
    case "list_services":
      return build(strings.describe.listServices, describeResult(() => strings.describe.servicesFound(asArray(asObject(output)["services"]).length)));
    case "find_slots":
      return build(
        strings.describe.findSlots(findSlotsWhat(context, input)),
        describeResult(() => {
          const slots = asArray(asObject(output)["slots"]).map(asObject);
          const first = slots[0];
          if (!first) return strings.describe.noSlotsFound;
          const more = asObject(output)["more_matching"];
          const earliest = `${dayAndTime(asString(first["start"]) ?? "", strings)}, ${strings.describe.technician(asString(first["technician"]) ?? "")}`;
          return strings.describe.slotsFound(slots.length, typeof more === "number" ? more : 0, earliest);
        }),
      );
    case "my_appointments":
      return build(
        strings.describe.myAppointments,
        describeResult(() => {
          const appointments = asArray(asObject(output)["appointments"]).map(asObject);
          if (appointments.length === 0) return strings.describe.noAppointments;
          const list = appointments
            .map((appointment) => {
              const text = `${outputServiceText(context, appointment)}, ${dayAndTime(asString(appointment["start"]) ?? "", strings)}`;
              return appointment["status"] === "cancelled" ? `${text} (${strings.describe.cancelledMark})` : text;
            })
            .join("; ");
          return strings.describe.appointmentsFound(appointments.length, list);
        }),
      );
    case "book_appointment": {
      const name = asString(input["customer_name"]) ?? "?";
      if (outcome === "ok") {
        const booked = asObject(asObject(output)["appointment"]);
        const what = `${outputServiceText(context, booked)}, ${dayAndTime(asString(booked["start"]) ?? "", strings)}, ${strings.describe.technician(asString(booked["technician"]) ?? "")}`;
        return { title: strings.describe.booked(what, name), result: strings.describe.changeDone };
      }
      const slot = context.offeredSlots.get(asString(input["slot_id"]) ?? "");
      const what = slot
        ? `${serviceText(context, slot.serviceId)}, ${dayAndTime(slot.start, strings)}, ${strings.describe.technician(slot.technician)}`
        : strings.describe.unknownSlot;
      return build(strings.describe.tryBook(what, name), describeResult(() => undefined));
    }
    case "move_appointment": {
      const appointmentId = asString(input["appointment_id"]);
      const before = appointmentId === undefined ? undefined : context.calendarBefore.get(appointmentId);
      if (outcome === "ok" && before) {
        const moved = asObject(asObject(output)["appointment"]);
        const to = `${dayAndTime(asString(moved["start"]) ?? "", strings)}, ${strings.describe.technician(asString(moved["technician"]) ?? technicianName(context, before.technicianId))}`;
        return {
          title: strings.describe.moved(serviceText(context, before.serviceId), dayAndTime(before.start, strings), to),
          result: strings.describe.changeDone,
        };
      }
      return build(strings.describe.tryMove(appointmentText(context, appointmentId)), describeResult(() => strings.describe.changeDone, appointmentId));
    }
    case "cancel_appointment": {
      const appointmentId = asString(input["appointment_id"]);
      const what = appointmentText(context, appointmentId);
      if (outcome === "ok") return { title: strings.describe.cancelled(what), result: strings.describe.changeDone };
      return build(strings.describe.tryCancel(what), describeResult(() => undefined, appointmentId));
    }
    case "hand_off": {
      // Only a hand_off that went through is titled as handed off; a refused or invalid one was an attempt.
      const reason = handoffReason(asString(input["reason"]), strings);
      const title = outcome === "refusal" || outcome === "invalid_call" ? strings.describe.tryHandOff(reason) : strings.describe.handOff(reason);
      return build(title, describeResult(() => strings.describe.handOffDone));
    }
    default:
      return { title: strings.describe.unknownTool, result: strings.describe.unknownToolResult };
  }
}

/** Describes the Step made of these Trace events (one Stop), or undefined when they are not a Step. */
export function describeStep(events: readonly TraceEvent[], context: DescribeContext): StepDescription | undefined {
  const { strings } = context;
  const [first, second] = events;
  if (!first) return undefined;
  switch (first.type) {
    case "tool_call":
      return describeToolCall(first, second, context);
    case "tool_call_skipped":
      return {
        title: strings.describe.wouldHave(strings.describe.toolNouns[first.name] ?? strings.describe.unknownToolNoun),
        result: first.why === "handed_off" ? strings.describe.skippedHandedOff : strings.describe.skippedStepLimit,
      };
    case "agent_message":
      return { title: strings.describe.replied };
    case "agent_text_not_sent":
      return { title: strings.describe.aside, quote: first.text };
    case "guard_tripped": {
      const guards = new Set(events.flatMap((event) => (event.type === "guard_tripped" ? [event.guard] : [])));
      const noted = events.some((event) => event.type === "system_note");
      return {
        title: strings.describe.blocked,
        result: withSentences(
          guards.has("price") ? strings.describe.blockedPrice : undefined,
          guards.has("claim") ? strings.describe.blockedClaim : undefined,
          guards.has("channel") ? strings.describe.blockedChannel : undefined,
          noted ? strings.describe.askedToRewrite : undefined,
        ),
        quote: first.blockedText,
      };
    }
    case "handoff":
      return first.raisedBy === "code"
        ? { title: strings.describe.handOffByCode, result: strings.describe.handOffByCodeReason(handoffReason(first.handoff.reason, strings)) }
        : { title: strings.describe.handOff(handoffReason(first.handoff.reason, strings)), result: strings.describe.handOffDone };
    case "model_failed": {
      const handoff = events.find((event) => event.type === "handoff");
      const reason = handoff?.type === "handoff" ? handoff.handoff.reason : "cannot_finish";
      const title = first.reason === "refused" ? strings.describe.modelRefused : strings.describe.modelFailed;
      return { title, result: strings.describe.handOffByCodeReason(handoffReason(reason, strings)) };
    }
    case "system_note":
      return { title: strings.describe.systemNote, result: strings.describe.systemNoteResult };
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
