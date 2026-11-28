// Every fixed text the Front desk writes, in one place: each Refusal with its message, and the one
// Handoff summary it writes itself. Refusal messages are written for the Agent to read, so they are
// English like the rest of the code. They say what to do next where that is clear. Internal: not
// exported from the package.

import type { Refusal } from "./types";

/**
 * The Handoff summary for an emergency hand_off whose summary is empty once trimmed, for the
 * colleague who picks it up, so they never get a blank entry (ADR 0001, addendum of 2026-11-27).
 * Hungarian, because the colleague is. Approved by the Owner on 2026-11-28.
 */
export const emptyEmergencySummary =
  "Az AI-asszisztens vészhelyzetet jelzett, de nem írt hozzá összefoglalót. Kérjük, azonnal hívja vissza az ügyfelet.";

export const refusals = {
  invalidRequest: (problem: string): Refusal => ({
    ok: false,
    reason: "invalid_request",
    message: `The request is not valid: ${problem}`,
  }),

  unknownService: (serviceId: string): Refusal => ({
    ok: false,
    reason: "unknown_service",
    message: `There is no Service with id "${serviceId}". Use one of the ids from the Service list.`,
  }),

  outsideServiceArea: (postcode: string): Refusal => ({
    ok: false,
    reason: "outside_service_area",
    message: `Postcode ${postcode} is outside the Service area. The company does not visit this address.`,
  }),

  pricedOnInspection: (serviceName: string): Refusal => ({
    ok: false,
    reason: "priced_on_inspection",
    message: `"${serviceName}" is priced on inspection and cannot be booked directly. It always needs a Handoff to a person at the company: hand off with reason "priced_on_inspection".`,
  }),

  slotNotOffered: (): Refusal => ({
    ok: false,
    reason: "slot_not_offered",
    message:
      "There is no offered Slot with this id. Only the id of a Slot returned by finding Slots can be booked or moved to. Find Slots and use one of their ids.",
  }),

  slotTooSoon: (): Refusal => ({
    ok: false,
    reason: "slot_too_soon",
    message:
      "This Slot is no longer bookable: the earliest bookable Slot is on the next working day. Find Slots again.",
  }),

  slotTaken: (): Refusal => ({
    ok: false,
    reason: "slot_taken",
    message:
      "This Slot has been taken since it was offered. Find Slots again and offer the Customer another one.",
  }),

  differentService: (): Refusal => ({
    ok: false,
    reason: "different_service",
    message:
      "This Slot is for a different Service than the Appointment. An Appointment can only be moved to a Slot for its own Service: find Slots for that Service. Nothing was changed.",
  }),

  // Deliberately the same for an id that does not exist and for another Customer's Appointment,
  // so the answer does not reveal that someone else's Appointment exists.
  appointmentNotFound: (): Refusal => ({
    ok: false,
    reason: "appointment_not_found",
    message:
      "This Customer has no Appointment with this id. Use an id from this Customer's own Appointments.",
  }),

  // The same reason, and the same answer for an id that does not exist and for another Customer's,
  // for the Appointment a Handoff names. The message says how to go on, since nothing was handed off.
  handoffAppointmentNotFound: (): Refusal => ({
    ok: false,
    reason: "appointment_not_found",
    message:
      "This Customer has no Appointment with this id, so nothing was handed off and the Conversation is still open. Call my_appointments and use an id from it, or call hand_off again without appointment_id.",
  }),

  appointmentCancelled: (): Refusal => ({
    ok: false,
    reason: "appointment_cancelled",
    message:
      "This Appointment is already cancelled, so it cannot be moved or cancelled again. If the Customer still wants a visit, find Slots and book a new Appointment.",
  }),

  lessThan24Hours: (): Refusal => ({
    ok: false,
    reason: "less_than_24_hours",
    message:
      'This Appointment starts less than 24 hours from now, or has already started or passed, so it cannot be moved or cancelled here. A person at the company must handle it: hand off with reason "late_change". Nothing was changed.',
  }),

  handedOff: (): Refusal => ({
    ok: false,
    reason: "handed_off",
    message:
      "This Conversation has been handed off to a person at the company. Take no further Steps in it: do not book, move, cancel or hand off again.",
  }),

  summarySaysNothing: (): Refusal => ({
    ok: false,
    reason: "summary_says_nothing",
    message:
      "This Handoff summary says nothing the colleague can use, so nothing was handed off and the Conversation is still open. Write, in Hungarian, what the Customer asked for and what the colleague needs to know to pick the Conversation up, then call hand_off again.",
  }),
};
