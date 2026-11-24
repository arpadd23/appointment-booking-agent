// Every Refusal the Front desk gives, with its message, in one place.
// Messages are written for the Agent to read, so they are English like the rest of the
// code. They say what to do next where that is clear. Internal: not exported from the package.

import type { Refusal } from "./types";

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
    message: `"${serviceName}" is priced on inspection and cannot be booked directly. It always needs a Handoff to a person at the company.`,
  }),

  slotNotOffered: (): Refusal => ({
    ok: false,
    reason: "slot_not_offered",
    message:
      "This Slot was not offered by the Front desk, or it was changed after it was offered. Only a Slot returned by finding Slots can be booked, exactly as returned.",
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
};
