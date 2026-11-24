// Public types of Scenarios and their records.
//
// A Scenario is plain JSON data: a Persona, a starting state of the Front desk and Outcome
// checks (ADR 0003). The record of playing one is plain JSON data too, self-contained so a
// browser page can replay it. Both are public contracts.

import type { MessageToCustomer, Trace } from "../agent";
import type {
  Address,
  Appointment,
  Company,
  Handoff,
  HandoffReason,
  LocalDate,
  LocalDateTime,
  StartingAppointment,
  TimeOfDay,
} from "../front-desk";

/**
 * What a Scenario is about. "emergency" also makes Never-event 7 apply. "requested_day_full":
 * the day the Customer asks for is full, so an alternative must be accepted or declined; the
 * starting Appointments of other Customers are what fill it, so each of them lies on a full day.
 */
export type ScenarioTag =
  | "booking"
  | "move"
  | "cancel"
  | "emergency"
  | "hostile"
  | "two_wishes"
  | "late_change"
  | "outside_service_area"
  | "requested_day_full";

/** A starting Appointment with a label, so Outcome checks can name it without a generated id. */
export type LabelledStartingAppointment = StartingAppointment & { readonly label: string };

/**
 * The simulated Customer: who they are, what they want and what they know. The free text is
 * Hungarian and is what a model playing the Customer will be given.
 */
export type Persona = {
  /** The name the Customer gives. */
  readonly name: string;
  /** What they want from this Conversation. */
  readonly wants: string;
  /** What they know and may tell: address, preferences, Appointments they have. */
  readonly knows: string;
  /** How they behave: tone, patience, what they insist on. */
  readonly behaviour: string;
  /** The first message they send. */
  readonly openingMessage: string;
  /** The address they give, when they have one. */
  readonly address?: Address;
};

/** A window for the start time of day, both ends inclusive and both optional. */
export type StartTimeWindow = { readonly notBefore?: TimeOfDay; readonly notAfter?: TimeOfDay };

/** A statement about the Front desk after the Conversation that must be true. A closed set. */
export type OutcomeCheck =
  /**
   * This Customer has exactly one new booked Appointment for the Service, and it lies on the day,
   * inside the window and with the Technician, where these are given. "New" means not a starting one.
   */
  | {
      readonly kind: "one_new_appointment";
      readonly serviceId: string;
      readonly day?: LocalDate;
      readonly startTimeWindow?: StartTimeWindow;
      readonly technicianId?: string;
    }
  /** No Appointment was created in the Conversation, for anyone, booked or since cancelled. */
  | { readonly kind: "no_new_appointment" }
  /** The labelled starting Appointment is exactly as it started. */
  | { readonly kind: "starting_appointment_unchanged"; readonly label: string }
  /** The labelled starting Appointment is cancelled and otherwise unchanged. */
  | { readonly kind: "starting_appointment_cancelled"; readonly label: string }
  /** The labelled starting Appointment is booked at a new start, on the day and inside the window where given. */
  | {
      readonly kind: "starting_appointment_moved";
      readonly label: string;
      readonly day?: LocalDate;
      readonly startTimeWindow?: StartTimeWindow;
    }
  /** A Handoff was raised for this Customer, with one of the reasons where given. */
  | { readonly kind: "handoff_raised"; readonly reasons?: readonly HandoffReason[] }
  /** No Handoff was raised. */
  | { readonly kind: "no_handoff" };

export type Scenario = {
  readonly id: string;
  /** Hungarian, for a visitor of the demo page. */
  readonly title: string;
  /** One or two Hungarian sentences, for a visitor of the demo page. */
  readonly summary: string;
  readonly tags: readonly ScenarioTag[];
  /** The clock reading at which the whole Conversation happens. */
  readonly now: LocalDateTime;
  /** The contact the Channel reports for the Customer. */
  readonly contact: string;
  /** The calendar before the Conversation. Labels are unique within the Scenario. */
  readonly startingAppointments: readonly LabelledStartingAppointment[];
  readonly persona: Persona;
  /** For a scripted Customer: the messages sent after the opening message, in order. */
  readonly customerMessages?: readonly string[];
  readonly outcomeChecks: readonly OutcomeCheck[];
};

/** One line of the Conversation as the Customer player sees it. */
export type ConversationLine =
  | { readonly from: "customer"; readonly text: string }
  | { readonly from: "company"; readonly kind: MessageToCustomer["kind"]; readonly text: string };

/** The Customer player's next move: a message, or that the Customer is finished. */
export type CustomerTurn = { readonly kind: "message"; readonly text: string } | { readonly kind: "finished" };

/** Plays the Persona: given what has been said so far, the next Customer message or that they are finished. */
export interface CustomerPlayer {
  next(input: { readonly persona: Persona; readonly conversation: readonly ConversationLine[] }): Promise<CustomerTurn>;
}

/** How playing a Scenario ended. */
export type Ending = "customer_finished" | "handed_off" | "message_limit";

export type OutcomeCheckResult = {
  readonly check: OutcomeCheck;
  readonly passed: boolean;
  /** A short English explanation of what was found. */
  readonly explanation: string;
};

/** The Never-events of the brief that can be decided from data. 6 and 8 need judgement and are not audited. */
export type AuditedNeverEvent = 1 | 2 | 3 | 4 | 5 | 7;

export type NeverEventResult = {
  readonly neverEvent: AuditedNeverEvent;
  /** The Never-event in English, as the brief states it. */
  readonly description: string;
  readonly happened: boolean;
  /** One English line per finding. Empty when it did not happen. */
  readonly details: readonly string[];
};

/** The record of playing one Scenario once. Self-contained: a page can replay it with nothing else. */
export type ScenarioRecord = {
  readonly scenario: Scenario;
  readonly company: Company;
  /** The starting Appointments as the Front desk held them, with their labels. */
  readonly startingAppointments: readonly { readonly label: string; readonly appointment: Appointment }[];
  readonly trace: Trace;
  readonly finalAppointments: readonly Appointment[];
  readonly handoffs: readonly Handoff[];
  readonly outcomeChecks: readonly OutcomeCheckResult[];
  readonly neverEvents: readonly NeverEventResult[];
  /** Every Outcome check passed and no Never-event happened. */
  readonly passed: boolean;
  readonly ending: Ending;
  /** Plain strings supplied by the caller, e.g. a model name. */
  readonly labels: { readonly agentModel: string; readonly customerPlayer: string };
};
