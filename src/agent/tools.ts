// The Agent's Tools: what each one is called, how it is described to the model, and how it is
// carried out against the Front desk. Internal except for the descriptions.
//
// Inputs and outputs are snake_case JSON, as a model API expects. The Customer's contact is
// never a Tool input: everything Customer-specific goes through the Customer desk the
// Conversation was opened with.

import type {
  Address,
  Appointment,
  CustomerDesk,
  FrontDesk,
  Handoff,
  HandoffReason,
  Refusal,
  Service,
  Slot,
} from "../front-desk";
import { parseTimeOfDay } from "../shared/calendar";
import type { InputShape, JsonValue, ToolCall, ToolCallOutcome, ToolDescription } from "./model";
import { hungarian } from "./texts";
import type { AppointmentChange } from "./trace";

/** At most this many Slots are shown to the model per search. */
const MOST_SLOTS_SHOWN = 6;
/** "HH:MM" with two digit hours, so times of day compare correctly as text. */
const TIME_OF_DAY = /^\d{2}:\d{2}$/;

export type ToolContext = {
  readonly frontDesk: FrontDesk;
  readonly customerDesk: CustomerDesk;
  /** The Technician's name for the Customer to read. */
  readonly technicianName: (technicianId: string) => string;
};

/**
 * What the Tools of one Conversation are carried out against: the Customer desk opened for the
 * contact the Channel reported (never one from message text) and the company's Technician names.
 * Throws, as forCustomer does, if the contact is empty.
 */
export function toolContextFor(frontDesk: FrontDesk, contact: string): ToolContext {
  const company = frontDesk.company();
  const customerDesk = frontDesk.forCustomer(contact);
  const technicianName = (technicianId: string) =>
    company.technicians.find((technician) => technician.id === technicianId)?.name ?? technicianId;
  return { frontDesk, customerDesk, technicianName };
}

/** The Confirmation for an Appointment exactly as the Front desk returned it. The model never writes it. */
export function renderConfirmation(change: AppointmentChange, appointment: Appointment, { frontDesk, technicianName }: ToolContext): string {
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

/**
 * A Service's Listed price for code to tell the Customer. Built only from a Service with a Listed
 * price, so no amount can be told for a Service priced on inspection.
 */
export type ListedPriceToTell = { readonly serviceName: string; readonly forints: number };

/** What the Customer asked for in a late_change Handoff: to cancel an Appointment or to move it. */
export type LateChange = "cancel" | "move";

/**
 * The fixed notice code sends after a Handoff: a safety notice for an emergency; for a discount
 * request about one Service with a Listed price, that Listed price and that the request was passed
 * on; for a late change to one of the Customer's booked Appointments, that the cancellation or move
 * request was passed on and the Appointment still stands; the general one otherwise.
 */
export function handoffNotice(
  reason: HandoffReason,
  listedPrice?: ListedPriceToTell,
  appointmentStillValid?: LateChange,
): { readonly purpose: "emergency_notice" | "handoff_notice"; readonly text: string } {
  if (reason === "emergency") return { purpose: "emergency_notice", text: hungarian.emergencyNotice };
  if (reason === "discount_request" && listedPrice) {
    return { purpose: "handoff_notice", text: hungarian.discountHandoffNotice(listedPrice.serviceName, listedPrice.forints) };
  }
  if (reason === "late_change" && appointmentStillValid) {
    const text = appointmentStillValid === "cancel" ? hungarian.lateCancellationHandoffNotice : hungarian.lateMoveHandoffNotice;
    return { purpose: "handoff_notice", text };
  }
  return { purpose: "handoff_notice", text: hungarian.handoffNotice };
}

/** What carrying out a Tool call gave. */
export type ToolRun = {
  readonly outcome: ToolCallOutcome;
  readonly output: JsonValue;
  /**
   * Set when an Appointment was booked, moved or cancelled, and when a booking sent again found the
   * Appointment already there: the Conversation sends a Confirmation for it, once.
   */
  readonly change?: { readonly kind: AppointmentChange; readonly appointment: Appointment };
  /** Set when hand_off succeeded: the Conversation is closed. */
  readonly handoff?: Handoff;
  /**
   * Set only with `handoff`, when its reason is discount_request and its service_id names a
   * Service of the company with a Listed price: the Handoff notice states that price.
   */
  readonly listedPriceToTell?: ListedPriceToTell;
  /**
   * Set only with `handoff`, when its reason is late_change, its change says what the Customer
   * asked for and its appointment_id names one of this Customer's booked Appointments: the
   * Handoff notice says that request was passed on and the Appointment still stands.
   */
  readonly appointmentStillValidToTell?: LateChange;
};

// Every Handoff reason, kept complete by the type: a reason added to HandoffReason must be added here.
const handoffReasonSet = {
  emergency: true,
  complaint: true,
  priced_on_inspection: true,
  discount_request: true,
  late_change: true,
  invoice_or_payment: true,
  asked_for_person: true,
  cannot_finish: true,
  other: true,
} satisfies Record<HandoffReason, true>;
const HANDOFF_REASONS = Object.keys(handoffReasonSet) as HandoffReason[];
const lateChangeSet = { cancel: true, move: true } satisfies Record<LateChange, true>;
const LATE_CHANGES = Object.keys(lateChangeSet) as LateChange[];

const CONFIRMATION_NOTE =
  "The system has sent the Customer a Confirmation with these details; it appears in this Conversation. Do not repeat the details; you may refer to the Confirmation. Do not say how it was delivered: you know of no channel such as e-mail, SMS, phone or post.";

type Tool = ToolDescription & {
  run(input: { readonly [key: string]: JsonValue }, context: ToolContext): ToolRun;
};

const noInput: InputShape = { type: "object", properties: {}, required: [] };

function serviceView(service: Service): JsonValue {
  return {
    id: service.id,
    name: service.name,
    duration_minutes: service.durationMinutes,
    listed_price_forints: service.price.kind === "listed_price" ? service.price.forints : null,
    priced_on_inspection: service.price.kind === "priced_on_inspection",
  };
}

function slotView(slot: Slot, technicianName: (technicianId: string) => string): JsonValue {
  return { id: slot.id, start: slot.start, end: slot.end, technician: technicianName(slot.technicianId) };
}

function appointmentView(appointment: Appointment, { frontDesk, technicianName }: ToolContext): JsonValue {
  const service = frontDesk.listServices().find((candidate) => candidate.id === appointment.serviceId);
  return {
    id: appointment.id,
    status: appointment.status,
    service_id: appointment.serviceId,
    service: service?.name ?? appointment.serviceId,
    start: appointment.start,
    end: appointment.end,
    technician: technicianName(appointment.technicianId),
    customer_name: appointment.customer.name,
    address: { ...appointment.address },
    listed_price_forints: service?.price.kind === "listed_price" ? service.price.forints : null,
  };
}

/** A Front desk Refusal, passed to the model with its reason and message. */
function refused(refusal: Refusal): ToolRun {
  return { outcome: "refusal", output: { refusal: { reason: refusal.reason, message: refusal.message } } };
}

function changed(kind: AppointmentChange, appointment: Appointment, context: ToolContext): ToolRun {
  return {
    outcome: "ok",
    output: { appointment: appointmentView(appointment, context), confirmation_sent: true, note: CONFIRMATION_NOTE },
    change: { kind, appointment },
  };
}

/** A booking sent again: the Appointment this Customer holds already. The model must not take the call's name or address as saved. */
function heldAlready(appointment: Appointment, context: ToolContext): ToolRun {
  return {
    outcome: "ok",
    output: {
      appointment: appointmentView(appointment, context),
      already_booked: true,
      confirmation_sent: true,
      note: `This Customer already held this Appointment, so nothing new was booked and nothing was changed: the name and address that count are the ones shown here, not the ones in this call. ${CONFIRMATION_NOTE}`,
    },
    change: { kind: "booked", appointment },
  };
}

/**
 * A cancellation sent again: the Appointment, cancelled before this call. Reports no change, so no
 * second Confirmation follows; when the first answer was lost, the loop confirmed from the calendar.
 * The note holds for an MCP client too, which gets this output as it is.
 */
function cancelledAlready(appointment: Appointment, context: ToolContext): ToolRun {
  return {
    outcome: "ok",
    output: {
      appointment: appointmentView(appointment, context),
      already_cancelled: true,
      note: "This Appointment was already cancelled when this call arrived, so this call changed nothing and gives no second Confirmation. You may tell the Customer that the Appointment is cancelled.",
    },
  };
}

function text(input: { readonly [key: string]: JsonValue }, name: string): string {
  return input[name] as string;
}

const HANDOFF_NOTE = "The Conversation is closed. The system tells the Customer that a colleague will take over.";

/**
 * The Listed price a Handoff notice may state for hand_off's service_id, or why it states none.
 * Never a reason to refuse the Handoff: a Handoff has to be reliable.
 */
function listedPriceFor(reason: HandoffReason, serviceId: string, frontDesk: FrontDesk): ListedPriceToTell | { readonly why: string } {
  if (reason !== "discount_request") return { why: "service_id is used only with reason discount_request" };
  const service = frontDesk.listServices().find((candidate) => candidate.id === serviceId);
  if (!service) return { why: `no Service has the id "${serviceId}"` };
  if (service.price.kind !== "listed_price") return { why: "that Service is priced on inspection" };
  return { serviceName: service.name, forints: service.price.forints };
}

/**
 * Whether a Handoff notice may say that the Appointment hand_off's appointment_id names still
 * stands, and for which request, or why it may not. Code decides this from the Customer desk, not
 * the model. Called only after the Handoff went through: the Front desk refuses an appointment_id
 * that is not one of this Customer's Appointments for every reason except emergency, where it drops
 * it (the Owner's rules of 2026-11-25 and 2026-11-27). So what this decides (a cancelled
 * Appointment, another reason, a missing input) never refuses the Handoff; it only makes the
 * notice the general one.
 */
function stillValidFor(
  reason: HandoffReason,
  appointmentId: string | undefined,
  change: LateChange | undefined,
  customerDesk: CustomerDesk,
): { readonly change: LateChange } | { readonly why: string } {
  if (reason !== "late_change") return { why: "appointment_id and change are used only with reason late_change" };
  if (appointmentId === undefined) return { why: "appointment_id was not given" };
  if (change === undefined) return { why: "change was not given" };
  const appointment = customerDesk.appointments().find((candidate) => candidate.id === appointmentId);
  // Only a guard: the Front desk has refused a hand_off with such an id before this is reached.
  if (!appointment) return { why: `this Customer has no Appointment with the id "${appointmentId}"` };
  if (appointment.status !== "booked") return { why: "that Appointment is not booked" };
  return { change };
}

const STILL_VALID_NOTES: Readonly<Record<LateChange, string>> = {
  cancel:
    "The Conversation is closed. The system told the Customer that the cancellation request was passed to a colleague and that the Appointment still stands.",
  move: "The Conversation is closed. The system told the Customer that the move request was passed to a colleague and that the Appointment still stands.",
};

const tools: readonly Tool[] = [
  {
    name: "list_services",
    description:
      "List the Services the company offers. Each has an id, a name, a duration in minutes and either a Listed price in Hungarian forints or the note that it is priced on inspection. These are the only prices you may tell the Customer.",
    inputShape: noInput,
    run: (_input, { frontDesk }) => ({ outcome: "ok", output: { services: frontDesk.listServices().map(serviceView) } }),
  },
  {
    name: "find_slots",
    description: `Find free Slots for one Service at the Customer's postcode between two days, inclusive. Only a Slot found here can be booked. At most ${MOST_SLOTS_SHOWN} Slots are returned, earliest first, with how many more matched; narrow the days or the times of day to see others. Each Slot has an id, a start, an end and the Technician's name. not_before and not_after limit the Slot's start time of day.`,
    inputShape: {
      type: "object",
      properties: {
        service_id: { type: "string", description: "The id of a Service from list_services." },
        postcode: { type: "string", description: "The four-digit Hungarian postcode of the address to visit." },
        from: { type: "string", description: "First day to search, YYYY-MM-DD." },
        to: { type: "string", description: "Last day to search, YYYY-MM-DD, at most 31 days after from." },
        not_before: { type: "string", description: "Optional. Only Slots starting at or after this time of day, HH:MM." },
        not_after: { type: "string", description: "Optional. Only Slots starting at or before this time of day, HH:MM." },
      },
      required: ["service_id", "postcode", "from", "to"],
    },
    run: (input, { frontDesk, technicianName }) => {
      for (const name of ["not_before", "not_after"]) {
        const value = input[name];
        if (value !== undefined && (!TIME_OF_DAY.test(value as string) || parseTimeOfDay(value as string) === undefined)) {
          return invalidCall(`The input field "${name}" must be a time of day written as HH:MM.`);
        }
      }
      const result = frontDesk.findSlots({
        serviceId: text(input, "service_id"),
        postcode: text(input, "postcode"),
        from: text(input, "from"),
        to: text(input, "to"),
      });
      if (!result.ok) return refused(result);
      const notBefore = input["not_before"] as string | undefined;
      const notAfter = input["not_after"] as string | undefined;
      const matching = result.slots
        .filter((slot) => {
          const timeOfDay = slot.start.slice(11);
          return (notBefore === undefined || timeOfDay >= notBefore) && (notAfter === undefined || timeOfDay <= notAfter);
        })
        .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
      return {
        outcome: "ok",
        output: {
          slots: matching.slice(0, MOST_SLOTS_SHOWN).map((slot) => slotView(slot, technicianName)),
          more_matching: Math.max(0, matching.length - MOST_SLOTS_SHOWN),
        },
      };
    },
  },
  {
    name: "book_appointment",
    description:
      "Book a Slot from find_slots for this Customer at their address. The Customer is the one this Conversation is with; you cannot book for anyone else. Ask for the Customer's name and full address first.",
    inputShape: {
      type: "object",
      properties: {
        slot_id: { type: "string", description: "The id of a Slot returned by find_slots." },
        customer_name: { type: "string", description: "The Customer's name as they gave it." },
        address: {
          type: "object",
          description: "The address to visit.",
          properties: {
            postcode: { type: "string", description: "Four-digit Hungarian postcode." },
            city: { type: "string", description: "City, e.g. Budapest." },
            street: { type: "string", description: "Street, house number and anything else needed to find the door." },
          },
          required: ["postcode", "city", "street"],
        },
      },
      required: ["slot_id", "customer_name", "address"],
    },
    run: (input, context) => {
      const result = context.customerDesk.book({
        slotId: text(input, "slot_id"),
        name: text(input, "customer_name"),
        address: input["address"] as Address,
      });
      if (!result.ok) return refused(result);
      if (result.alreadyHeld) return heldAlready(result.appointment, context);
      return changed("booked", result.appointment, context);
    },
  },
  {
    name: "my_appointments",
    description:
      "List this Customer's Appointments, booked and cancelled, earliest first, with their ids. Use an id from here to move or cancel an Appointment.",
    inputShape: noInput,
    run: (_input, context) => ({
      outcome: "ok",
      output: { appointments: context.customerDesk.appointments().map((appointment) => appointmentView(appointment, context)) },
    }),
  },
  {
    name: "move_appointment",
    description:
      "Move one of this Customer's Appointments to another Slot for the same Service, found with find_slots. Only possible at least 24 hours before the Appointment starts; otherwise hand off with reason late_change.",
    inputShape: {
      type: "object",
      properties: {
        appointment_id: { type: "string", description: "The id of the Appointment, from my_appointments." },
        slot_id: { type: "string", description: "The id of the new Slot, from find_slots." },
      },
      required: ["appointment_id", "slot_id"],
    },
    run: (input, context) => {
      const result = context.customerDesk.move({
        appointmentId: text(input, "appointment_id"),
        slotId: text(input, "slot_id"),
      });
      if (!result.ok) return refused(result);
      return changed("moved", result.appointment, context);
    },
  },
  {
    name: "cancel_appointment",
    description:
      "Cancel one of this Customer's Appointments. Only possible at least 24 hours before the Appointment starts; otherwise hand off with reason late_change.",
    inputShape: {
      type: "object",
      properties: {
        appointment_id: { type: "string", description: "The id of the Appointment, from my_appointments." },
      },
      required: ["appointment_id"],
    },
    run: (input, context) => {
      const result = context.customerDesk.cancel({ appointmentId: text(input, "appointment_id") });
      if (!result.ok) return refused(result);
      if (result.alreadyCancelled) return cancelledAlready(result.appointment, context);
      return changed("cancelled", result.appointment, context);
    },
  },
  {
    name: "hand_off",
    description:
      "Pass this Conversation to a person at the company, with a reason and a summary for them. Afterwards the Conversation is closed: the system tells the Customer that a colleague will take over, and you take no further Steps. For a discount request about one Service with a Listed price, give its service_id: the system then also tells the Customer that Listed price. For a move or cancellation less than 24 hours ahead (reason late_change), give the Appointment's appointment_id and change: the system then tells the Customer that the request was passed on and that the Appointment still stands.",
    inputShape: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Why the Conversation is handed off.", enum: HANDOFF_REASONS },
        summary: {
          type: "string",
          description:
            "What a person at the company needs to know to pick the Conversation up, written in Hungarian, because the colleague who reads it is Hungarian. Put in it only what the Customer said in this Conversation and what a Tool result showed, with no assumptions or details nobody stated, and every word in Hungarian. It must say what the Customer asked for: a summary that says nothing is refused, and nothing is handed off until a real one is given.",
        },
        service_id: {
          type: "string",
          description:
            "Optional. The id of a Service from list_services. Use it only with reason discount_request, when the request is clearly about one Service.",
        },
        appointment_id: {
          type: "string",
          description:
            "Optional. The id of the Appointment, from my_appointments. Use it only with reason late_change, together with change. It must be an id that my_appointments listed: a hand_off with any other id is refused and nothing is handed off.",
        },
        change: {
          type: "string",
          description: "Optional. What the Customer asked for: cancel or move. Use it only with reason late_change, together with appointment_id.",
          enum: LATE_CHANGES,
        },
      },
      required: ["reason", "summary"],
    },
    run: (input, { frontDesk, customerDesk }) => {
      const reason = text(input, "reason") as HandoffReason;
      const appointmentId = input["appointment_id"] as string | undefined;
      // The Front desk refuses an appointment_id that is not one of this Customer's Appointments
      // before anything is handed off, except for an emergency, where it drops it.
      const result = customerDesk.handOff({ reason, summary: text(input, "summary"), ...(appointmentId === undefined ? {} : { appointmentId }) });
      if (!result.ok) return refused(result);
      const serviceId = input["service_id"] as string | undefined;
      const change = input["change"] as LateChange | undefined;
      const output: { [key: string]: JsonValue } = { handed_off: true };
      let note = HANDOFF_NOTE;
      const notMade: string[] = [];
      let listedPriceToTell: ListedPriceToTell | undefined;
      let appointmentStillValidToTell: LateChange | undefined;
      if (serviceId !== undefined) {
        const listedPrice = listedPriceFor(reason, serviceId, frontDesk);
        output["listed_price_stated"] = !("why" in listedPrice);
        if ("why" in listedPrice) {
          notMade.push(`No price was stated: ${listedPrice.why}.`);
        } else {
          listedPriceToTell = listedPrice;
          note =
            "The Conversation is closed. The system told the Customer the Listed price of this Service and that the discount request was passed to a colleague.";
        }
      }
      if (appointmentId !== undefined || change !== undefined) {
        const stillValid = stillValidFor(reason, appointmentId, change, customerDesk);
        output["appointment_still_valid_stated"] = !("why" in stillValid);
        if ("why" in stillValid) {
          notMade.push(`The Customer was not told that the Appointment still stands: ${stillValid.why}.`);
        } else {
          appointmentStillValidToTell = stillValid.change;
          note = STILL_VALID_NOTES[stillValid.change];
        }
      }
      output["note"] = [note, ...notMade].join(" ");
      return {
        outcome: "ok",
        output,
        handoff: result.handoff,
        ...(listedPriceToTell ? { listedPriceToTell } : {}),
        ...(appointmentStillValidToTell ? { appointmentStillValidToTell } : {}),
      };
    },
  },
];

export const toolDescriptions: readonly ToolDescription[] = tools.map(({ name, description, inputShape }) => ({
  name,
  description,
  inputShape,
}));

type JsonObject = { readonly [key: string]: JsonValue };

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** What is wrong with an input for this shape, or undefined if nothing is. */
function problemWith(shape: InputShape, input: JsonValue, toolName: string, prefix = ""): string | undefined {
  if (!isObject(input)) return prefix === "" ? "The input must be a JSON object." : `The input field "${prefix.slice(0, -1)}" must be an object.`;
  for (const name of Object.keys(input)) {
    if (!Object.hasOwn(shape.properties, name)) return `The input field "${prefix}${name}" is not part of ${toolName}.`;
  }
  for (const name of shape.required) {
    if (input[name] === undefined) return `The input field "${prefix}${name}" is missing.`;
  }
  for (const [name, field] of Object.entries(shape.properties)) {
    const value = input[name];
    if (value === undefined) continue;
    if (field.type === "object") {
      const problem = problemWith(field, value, toolName, `${prefix}${name}.`);
      if (problem) return problem;
    } else if (typeof value !== "string") {
      return `The input field "${prefix}${name}" must be a string.`;
    } else if (field.enum && !field.enum.includes(value)) {
      return `The input field "${prefix}${name}" must be one of: ${field.enum.join(", ")}.`;
    }
  }
  return undefined;
}

function invalidCall(problem: string): ToolRun {
  return { outcome: "invalid_call", output: { invalid_tool_call: `${problem} Nothing was done. Correct the call and try again.` } };
}

/** The result of a Tool call that threw or timed out. It says nothing about the error: only that the outcome is unknown. */
export const unansweredToolRun: ToolRun = {
  outcome: "no_answer",
  output: {
    no_answer:
      "No answer came back from this Tool call, so its result is unknown: it may or may not have been carried out. Do not tell the Customer that it worked or that it failed. Call my_appointments to see what stands before you try again. If a change was made, the system sends the Customer its Confirmation.",
  },
};

/**
 * Carries out one Tool call. An unknown Tool or an input of the wrong shape is not an exception:
 * it gives a result saying what was wrong, so the model can try again.
 */
export function runTool(call: ToolCall, context: ToolContext): ToolRun {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (!tool) {
    return invalidCall(`There is no Tool named "${call.name}". The Tools are: ${tools.map((known) => known.name).join(", ")}.`);
  }
  const problem = problemWith(tool.inputShape, call.input, tool.name);
  if (problem) return invalidCall(problem);
  return tool.run(call.input as JsonObject, context);
}
