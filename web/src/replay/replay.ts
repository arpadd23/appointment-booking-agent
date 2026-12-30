// Turns a ScenarioRecord and a position in its Trace into what each pane of the page shows.
// Pure: no React, no DOM.
//
// A position counts Stops: 0 is before anything happened, `replay.length` is the end. A Stop is
// one thing a visitor can see happen: a message, or one Tool call together with its result and
// what it caused at once (a Confirmation, a Handoff).

import type { AppointmentChange, SystemMessageEvent, TraceEvent } from "../../../src/agent";
import type { Appointment } from "../../../src/front-desk";
import type { ScenarioRecord } from "../../../src/scenarios";
import type { Strings } from "../strings";
import { describeStep, offeredSlotsIn, type StepDescription } from "./describe";

/** How an Appointment stands compared with the start of the Conversation. */
export type CalendarChange = "unchanged" | "new" | "moved" | "cancelled";

export type CalendarEntry = {
  /** The Appointment as it stands at this position. */
  readonly appointment: Appointment;
  /** False for another Customer's Appointment, which the conversation could not reach. */
  readonly ofThisCustomer: boolean;
  /** "cancelled" wins over "moved"; a new Appointment that was later cancelled is "cancelled" with `isNew`. */
  readonly change: CalendarChange;
  /** Created in this Conversation. */
  readonly isNew: boolean;
  /** Where a moved Appointment was when it first appeared. */
  readonly movedFrom?: { readonly start: string; readonly end: string; readonly technicianId: string };
  /** Changed by the Stop just before this position. */
  readonly changedNow: boolean;
};

/** One line of the conversation pane. `stop` is the index of the Stop that produced it. */
export type ConversationLine =
  | { readonly kind: "customer"; readonly stop: number; readonly text: string }
  | { readonly kind: "agent"; readonly stop: number; readonly text: string }
  /** Rendered by the system from the real Appointment, not written by the model. */
  | {
      readonly kind: "confirmation";
      readonly stop: number;
      readonly change: AppointmentChange;
      readonly appointment: Appointment;
      readonly text: string;
    }
  /** A message the model wrote that a guard blocked: the Customer never received it. */
  | { readonly kind: "withheld"; readonly stop: number; readonly text: string }
  /** A fixed text the system sent, e.g. that a colleague takes over, or the emergency safety notice. */
  | {
      readonly kind: "notice";
      readonly stop: number;
      readonly purpose: SystemMessageEvent["purpose"];
      readonly text: string;
    };

/**
 * How a Step should stand out. "refused": the rules did not allow a Tool call. "blocked": a guard
 * stopped a message. "handoff": the Conversation went to a person. "skipped": a call the system did
 * not carry out. "invalid": a malformed or unknown Tool call. "plain": anything else.
 */
export type StepTone = "plain" | "refused" | "blocked" | "handoff" | "skipped" | "invalid";

/** One entry of the Steps pane. */
export type StepEntry = {
  readonly stop: number;
  /** Which Customer message (1-based) this Step answers. */
  readonly turn: number;
  readonly tone: StepTone;
  readonly description: StepDescription;
  /** The Trace events behind this Step, exactly as the record given has them, for the raw-data view. */
  readonly events: readonly TraceEvent[];
};

export type Frame = {
  /** Between 0 (nothing happened yet) and the replay's length (the end). */
  readonly position: number;
  readonly atEnd: boolean;
  /** Which panes the Stop just before this position changed. */
  readonly changed: { readonly conversation: boolean; readonly steps: boolean; readonly calendar: boolean };
  readonly conversation: readonly ConversationLine[];
  readonly steps: readonly StepEntry[];
  readonly calendar: readonly CalendarEntry[];
};

/** What kind of moment a Stop is, for the timeline. */
export type Moment = "customer" | "agent" | "action" | "refused" | "blocked" | "handoff" | "change" | "notice";

/** One thing a visitor can see happen, made of one or more Trace events in order. */
export type Stop = {
  readonly events: readonly TraceEvent[];
  readonly moment: Moment;
  /** The Step this Stop is, if it is one. */
  readonly step?: StepEntry;
  readonly lines: readonly ConversationLine[];
  /** The whole calendar after this Stop, by Appointment id. */
  readonly calendarAfter: ReadonlyMap<string, Appointment>;
};

export type Replay = {
  readonly record: ScenarioRecord;
  readonly stops: readonly Stop[];
  /** The number of Stops: the position of the end. */
  readonly length: number;
  /** The calendar before anything happened. */
  readonly startingCalendar: ReadonlyMap<string, Appointment>;
  /** Every Appointment as it first appeared: at the start, or when it was booked. */
  readonly firstSeen: ReadonlyMap<string, Appointment>;
  /** The contact of this Conversation's Customer, as the Front desk keeps it. */
  readonly contact: string;
};

/** Groups the Trace events into Stops. */
function groupEvents(events: readonly TraceEvent[]): TraceEvent[][] {
  const groups: TraceEvent[][] = [];
  let index = 0;
  /** Takes the next event into `into` while it matches. */
  const absorb = (into: TraceEvent[], matches: (event: TraceEvent) => boolean): boolean => {
    const following = events[index];
    if (following && matches(following)) {
      into.push(following);
      index++;
      return true;
    }
    return false;
  };
  while (index < events.length) {
    const event = events[index] as TraceEvent;
    index++;
    const group: TraceEvent[] = [event];
    if (event.type === "tool_call") {
      if (absorb(group, (next) => next.type === "tool_result" && next.toolCallId === event.toolCallId)) {
        // What the result caused at once: a Confirmation, or the Handoff the Agent asked for.
        absorb(group, (next) => next.type === "confirmation");
        absorb(group, (next) => next.type === "handoff" && next.raisedBy === "agent");
      }
    }
    if (event.type === "model_failed") {
      // The system hands off right after a model call failed; that is one thing a visitor sees happen.
      absorb(group, (next) => next.type === "handoff" && next.raisedBy === "code");
    }
    if (event.type === "guard_tripped") {
      // Several guards can block the same message; that is one blocked message.
      while (absorb(group, (next) => next.type === "guard_tripped" && next.blockedText === event.blockedText));
      // The system's note to the model about it.
      absorb(group, (next) => next.type === "system_note");
    }
    groups.push(group);
  }
  return groups;
}

function toneOf(events: readonly TraceEvent[]): StepTone {
  const [first, second] = events;
  if (first?.type === "tool_call") {
    if (events.some((event) => event.type === "handoff")) return "handoff";
    if (second?.type === "tool_result" && second.outcome === "refusal") return "refused";
    if (second?.type === "tool_result" && second.outcome === "invalid_call") return "invalid";
    return "plain";
  }
  if (first?.type === "tool_call_skipped") return "skipped";
  if (first?.type === "guard_tripped") return "blocked";
  if (first?.type === "handoff" || first?.type === "model_failed") return "handoff";
  return "plain";
}

function linesOf(events: readonly TraceEvent[], stop: number): ConversationLine[] {
  const lines: ConversationLine[] = [];
  for (const event of events) {
    if (event.type === "customer_message") lines.push({ kind: "customer", stop, text: event.text });
    if (event.type === "agent_message") lines.push({ kind: "agent", stop, text: event.text });
    if (event.type === "guard_tripped" && event === events[0]) lines.push({ kind: "withheld", stop, text: event.blockedText });
    if (event.type === "system_message") lines.push({ kind: "notice", stop, purpose: event.purpose, text: event.text });
    if (event.type === "confirmation") {
      lines.push({ kind: "confirmation", stop, change: event.change, appointment: event.appointment, text: event.text });
    }
  }
  return lines;
}

function momentOf(events: readonly TraceEvent[], tone: StepTone | undefined): Moment {
  if (events.some((event) => event.type === "confirmation")) return "change";
  if (tone === "handoff" || tone === "refused" || tone === "blocked") return tone;
  const first = events[0];
  if (first?.type === "customer_message") return "customer";
  if (first?.type === "agent_message") return "agent";
  if (first?.type === "system_message") return "notice";
  return "action";
}

/** The contact as the Front desk keeps it: trimmed and lower-cased. */
function normalisedContact(contact: string): string {
  return contact.trim().toLowerCase();
}

/** The record as Stops, with each Step described in the language of `strings`. */
export function replayOf(record: ScenarioRecord, strings: Strings): Replay {
  const startingCalendar = new Map(record.startingAppointments.map(({ appointment }) => [appointment.id, appointment]));
  const context = {
    strings,
    company: record.company,
    contact: normalisedContact(record.trace.contact),
    offeredSlots: offeredSlotsIn(record.trace.events),
  };
  let calendar: ReadonlyMap<string, Appointment> = startingCalendar;
  const firstSeen = new Map(startingCalendar);
  let turn = 0;
  const stops = groupEvents(record.trace.events).map((events, index): Stop => {
    if (events.some((event) => event.type === "customer_message")) turn++;
    const description = describeStep(events, { ...context, calendarBefore: calendar });
    const step = description && { stop: index, turn, tone: toneOf(events), description, events };
    const confirmations = events.flatMap((event) => (event.type === "confirmation" ? [event.appointment] : []));
    if (confirmations.length > 0) {
      const next = new Map(calendar);
      for (const appointment of confirmations) {
        next.set(appointment.id, appointment);
        if (!firstSeen.has(appointment.id)) firstSeen.set(appointment.id, appointment);
      }
      calendar = next;
    }
    const lines = linesOf(events, index);
    const moment = momentOf(events, step?.tone);
    return step ? { events, moment, step, lines, calendarAfter: calendar } : { events, moment, lines, calendarAfter: calendar };
  });
  return { record, stops, length: stops.length, startingCalendar, firstSeen, contact: context.contact };
}

function earliestFirst(a: Appointment, b: Appointment): number {
  if (a.start !== b.start) return a.start < b.start ? -1 : 1;
  return a.technicianId < b.technicianId ? -1 : a.technicianId > b.technicianId ? 1 : 0;
}

function calendarEntry(replay: Replay, appointment: Appointment, changedNow: ReadonlySet<string>): CalendarEntry {
  const first = replay.firstSeen.get(appointment.id) ?? appointment;
  const isNew = !replay.startingCalendar.has(appointment.id);
  const moved = first.start !== appointment.start || first.technicianId !== appointment.technicianId;
  const change: CalendarChange =
    appointment.status === "cancelled" ? "cancelled" : moved ? "moved" : isNew ? "new" : "unchanged";
  const entry = {
    appointment,
    ofThisCustomer: appointment.customer.contact === replay.contact,
    change,
    isNew,
    changedNow: changedNow.has(appointment.id),
  };
  return moved ? { ...entry, movedFrom: { start: first.start, end: first.end, technicianId: first.technicianId } } : entry;
}

export function frameAt(replay: Replay, requested: number): Frame {
  const position = Math.min(Math.max(Math.trunc(requested) || 0, 0), replay.length);
  const shown = replay.stops.slice(0, position);
  const last = shown.at(-1);
  const calendar = last?.calendarAfter ?? replay.startingCalendar;
  const changedNow = new Set(last?.events.flatMap((event) => (event.type === "confirmation" ? [event.appointmentId] : [])));
  return {
    position,
    atEnd: position === replay.length,
    changed: {
      conversation: (last?.lines.length ?? 0) > 0,
      steps: last?.step !== undefined,
      calendar: changedNow.size > 0,
    },
    conversation: shown.flatMap((stop) => stop.lines),
    steps: shown.flatMap((stop) => (stop.step ? [stop.step] : [])),
    calendar: [...calendar.values()].sort(earliestFirst).map((appointment) => calendarEntry(replay, appointment, changedNow)),
  };
}
