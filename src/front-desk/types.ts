// Public types of the Front desk.
//
// Time: every time is a wall-clock value in company local time, written as a string.
// There is one company time zone and the Front desk never converts to or from any
// other zone. Whoever supplies the clock is responsible for turning "now" into
// company local time.

/** A calendar day in company local time: "YYYY-MM-DD". */
export type LocalDate = string;

/** A time of day in company local time: "HH:MM" (24 hour clock). */
export type TimeOfDay = string;

/** A moment in company local time: "YYYY-MM-DDTHH:MM". No seconds, no offset. */
export type LocalDateTime = string;

/** Supplies "now" in company local time. Passed in from outside; the Front desk has no clock of its own. */
export type Clock = () => LocalDateTime;

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** The hours a Technician works on one day of the week, start inclusive, end exclusive. */
export type DailyHours = { readonly start: TimeOfDay; readonly end: TimeOfDay };

/** A Technician's week. A day that is missing is a day off. */
export type WorkingHours = Readonly<Partial<Record<Weekday, DailyHours>>>;

export type Price =
  /** A Listed price in whole Hungarian forints (an integer). */
  | { readonly kind: "listed_price"; readonly forints: number }
  | { readonly kind: "priced_on_inspection" };

export type Service = {
  readonly id: string;
  readonly name: string;
  readonly durationMinutes: number;
  readonly price: Price;
  /** When present, only a Technician with this qualification may carry out the Service. */
  readonly requiredQualification?: string;
};

export type Technician = {
  readonly id: string;
  readonly name: string;
  readonly workingHours: WorkingHours;
  readonly qualifications: readonly string[];
};

export type CompanySetup = {
  readonly companyName: string;
  readonly services: readonly Service[];
  readonly technicians: readonly Technician[];
  /**
   * The Service area as prefixes of four-digit Hungarian postcodes, e.g. "111" covers 1111 to 1119
   * (Budapest district XI). A postcode is inside the Service area when it starts with any prefix.
   */
  readonly serviceArea: readonly string[];
  /** Minimum minutes between two Appointments of the same Technician. Defaults to 30. */
  readonly gapMinutes?: number;
};

/** A specific start time with a specific Technician for a specific Service, offered by the Front desk. */
export type Slot = {
  readonly id: string;
  readonly serviceId: string;
  readonly technicianId: string;
  readonly start: LocalDateTime;
  readonly end: LocalDateTime;
};

/**
 * The Customer an Appointment is for. `contact` is the contact detail the Channel reports,
 * trimmed and lower-cased; it is what identifies the Customer. `name` is what they gave when booking.
 */
export type Customer = {
  readonly name: string;
  readonly contact: string;
};

export type Address = {
  /** Four-digit Hungarian postcode, e.g. "1114". */
  readonly postcode: string;
  readonly city: string;
  /** Street, house number and anything else needed to find the door. */
  readonly street: string;
};

/** "booked" occupies the calendar; "cancelled" is kept for the record and occupies nothing. */
export type AppointmentStatus = "booked" | "cancelled";

/** A Slot taken by a Customer for a visit at an address. Moving it keeps its id. */
export type Appointment = {
  readonly id: string;
  readonly status: AppointmentStatus;
  readonly serviceId: string;
  readonly technicianId: string;
  readonly start: LocalDateTime;
  readonly end: LocalDateTime;
  readonly customer: Customer;
  readonly address: Address;
};

/**
 * An Appointment the calendar starts with, e.g. for a Scenario. It names its Technician and may
 * lie today or in the past, which booking through offered Slots cannot produce. It is checked
 * against every calendar rule except the earliest bookable day, and is booked.
 */
export type StartingAppointment = {
  /** The Customer's name and the contact that identifies them. */
  readonly customer: Customer;
  readonly serviceId: string;
  readonly technicianId: string;
  readonly start: LocalDateTime;
  readonly address: Address;
};

/** Why a Conversation is passed to a person at the company. A closed set. */
export type HandoffReason =
  | "emergency"
  | "complaint"
  | "priced_on_inspection"
  | "discount_request"
  | "late_change"
  | "invoice_or_payment"
  | "asked_for_person"
  | "cannot_finish"
  | "other";

/** Passing a Conversation to a person at the company, with a reason and a summary. */
export type Handoff = {
  readonly id: string;
  /** The contact of the Customer whose Conversation was handed off, trimmed and lower-cased. */
  readonly contact: string;
  readonly reason: HandoffReason;
  readonly summary: string;
  /** The clock reading when the Handoff was raised. */
  readonly raisedAt: LocalDateTime;
};

/** Why the Front desk will not do what was asked. A closed set, so the Agent can act on it. */
export type RefusalReason =
  | "invalid_request"
  | "unknown_service"
  | "outside_service_area"
  | "priced_on_inspection"
  | "slot_not_offered"
  | "slot_too_soon"
  | "slot_taken"
  | "different_service"
  | "appointment_not_found"
  | "appointment_cancelled"
  | "less_than_24_hours"
  | "handed_off"
  /** A Handoff summary too short to tell the colleague anything: nothing was handed off. */
  | "summary_says_nothing";

/** The Front desk's answer when it will not do what was asked, with the reason. */
export type Refusal = {
  readonly ok: false;
  readonly reason: RefusalReason;
  /** A plain English explanation, for the Agent to read. Not for parsing. */
  readonly message: string;
};

export type FindSlotsRequest = {
  readonly serviceId: string;
  readonly postcode: string;
  /** First day to search, inclusive. */
  readonly from: LocalDate;
  /** Last day to search, inclusive. At most 31 days after `from`. */
  readonly to: LocalDate;
};

export type FindSlotsResult = { readonly ok: true; readonly slots: readonly Slot[] } | Refusal;

export type BookRequest = {
  /** The id of a Slot the Front desk offered. */
  readonly slotId: string;
  /** The Customer's name as they gave it. */
  readonly name: string;
  readonly address: Address;
};

export type MoveRequest = {
  readonly appointmentId: string;
  /** The id of an offered Slot for the same Service. */
  readonly slotId: string;
};

export type CancelRequest = { readonly appointmentId: string };

export type HandOffRequest = {
  readonly reason: HandoffReason;
  /**
   * What a person at the company needs to know to pick the Conversation up. Trimmed, it needs at
   * least 20 characters and 3 words, or the Handoff is refused with reason summary_says_nothing.
   * Not for reason emergency: its summary is kept as written, trimmed, and an empty one is replaced
   * by a fixed text from the Front desk.
   */
  readonly summary: string;
  /**
   * Optional. The Appointment the Handoff is about. When given, it must be one of this Customer's
   * Appointments, booked or cancelled; otherwise the Handoff is refused with reason
   * appointment_not_found, alike for an id that does not exist and for another Customer's.
   * Not for reason emergency: there an id that is not this Customer's is dropped and never becomes
   * part of the Handoff. An emergency is refused only after a Handoff.
   */
  readonly appointmentId?: string;
};

/**
 * Answer to book, move and cancel: the Appointment as it now stands, or a Refusal.
 * `alreadyHeld` is set only by book, when this Customer already had a booked Appointment for exactly
 * that Slot: nothing was added or changed, and its name and address are the ones it was booked with.
 * `alreadyCancelled` is set only by cancel, when the Appointment was cancelled before: nothing was changed.
 */
export type AppointmentResult =
  | { readonly ok: true; readonly appointment: Appointment; readonly alreadyHeld?: true; readonly alreadyCancelled?: true }
  | Refusal;

export type HandOffResult = { readonly ok: true; readonly handoff: Handoff } | Refusal;

/**
 * The Front desk as it is open to one Customer during one Conversation. It is bound to the
 * contact the Channel reported and cannot see or change anything of another Customer.
 */
export interface CustomerDesk {
  /** This Customer's Appointments, booked and cancelled, earliest first. */
  appointments(): readonly Appointment[];
  /** Sent again for a Slot this Customer already holds, gives that Appointment back instead of a second one. */
  book(request: BookRequest): AppointmentResult;
  move(request: MoveRequest): AppointmentResult;
  /** Sent again for an Appointment of this Customer's that is already cancelled, gives it back as it is. */
  cancel(request: CancelRequest): AppointmentResult;
  /** Ends the Conversation: afterwards this desk refuses book, move, cancel and handOff. */
  handOff(request: HandOffRequest): HandOffResult;
}

/**
 * The company as the outside may see it: what an Agent, a Scenario record or a demo page needs
 * to name things. Technicians appear by id and name only, without working hours or qualifications.
 */
export type Company = {
  readonly companyName: string;
  /** The Service list, as listServices gives it. */
  readonly services: readonly Service[];
  readonly technicians: readonly { readonly id: string; readonly name: string }[];
  /** The Service area as prefixes of four-digit Hungarian postcodes. */
  readonly serviceArea: readonly string[];
};

/** The company's calendar and booking rules as one body. The only place an Appointment can be created. */
export interface FrontDesk {
  /** The company this Front desk keeps the calendar for. A copy. */
  company(): Company;
  listServices(): readonly Service[];
  findSlots(request: FindSlotsRequest): FindSlotsResult;
  /** Every Appointment in the calendar, booked and cancelled, earliest first. Not for the Agent. */
  appointments(): readonly Appointment[];
  /** Every Handoff so far, earliest first. */
  handoffs(): readonly Handoff[];
  /**
   * Opens the Front desk to one Customer for one Conversation. `contact` must come from the
   * Channel, never from message text. Throws if it is empty.
   */
  forCustomer(contact: string): CustomerDesk;
}
