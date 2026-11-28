// Outcome checks: statements about the Front desk after a Conversation (ADR 0003). Internal.
// They read the final state, never the wording of the Conversation. The exceptions read only what
// reached the Customer: listed_price_told reads which forint amounts did, not how they were put;
// appointment_still_valid_told reads whether code's fixed notice after a late change did, never
// what the Agent wrote.

// The amounts are read with the guard's own pattern, as the Never-event audit reads them; the
// fixed notices are the texts code sends.
import { hungarian } from "../agent/texts";
import type { Address, Appointment, Handoff, Service } from "../front-desk";
import type { OutcomeCheck, OutcomeCheckResult, Scenario, StartTimeWindow } from "./types";

/** What the checks read: the Front desk before and after the Conversation, and what reached the Customer. */
export type FinalState = {
  /** The Customer's contact, trimmed and lower-cased as the Front desk keeps it. */
  readonly contact: string;
  readonly startingAppointments: readonly { readonly label: string; readonly appointment: Appointment }[];
  readonly finalAppointments: readonly Appointment[];
  readonly handoffs: readonly Handoff[];
  /** The company's Services. */
  readonly services: readonly Service[];
  /** The text of every Agent message and system message that was sent to the Customer, in order. */
  readonly messagesSent: readonly string[];
};

/** A Scenario that names a label it does not have, or uses one twice, is a programmer error. */
export function checkScenarioLabels(scenario: Scenario): void {
  const labels = new Set<string>();
  for (const starting of scenario.startingAppointments) {
    if (labels.has(starting.label)) throw new Error(`Two starting Appointments share the label "${starting.label}".`);
    labels.add(starting.label);
  }
  scenario.outcomeChecks.forEach((check, index) => {
    if ("label" in check && !labels.has(check.label)) {
      throw new Error(`Outcome check ${index + 1} names the starting Appointment "${check.label}", which the Scenario does not have.`);
    }
  });
}

function windowText(window: StartTimeWindow): string {
  return `${window.notBefore ?? "any time"} to ${window.notAfter ?? "any time"}`;
}

/** Why the Appointment's start does not fit the day and window, or undefined if it fits. */
function misfit(appointment: Appointment, day: string | undefined, window: StartTimeWindow | undefined): string | undefined {
  const startDay = appointment.start.slice(0, 10);
  const startTime = appointment.start.slice(11);
  if (day !== undefined && startDay !== day) return `it starts at ${appointment.start}, not on ${day}`;
  if (window && ((window.notBefore !== undefined && startTime < window.notBefore) || (window.notAfter !== undefined && startTime > window.notAfter))) {
    return `it starts at ${appointment.start}, outside the window ${windowText(window)}`;
  }
  return undefined;
}

/** The whole address as one text: postcode, city and street. */
export function addressText(address: Address): string {
  return `${address.postcode} ${address.city}, ${address.street}`;
}

/** Whether the whole address text includes the part, trimmed, case-insensitively. */
export function addressIncludes(address: Address, part: string): boolean {
  return addressText(address).toLowerCase().includes(part.trim().toLowerCase());
}

function quotedList(parts: readonly string[]): string {
  return parts.map((part) => `"${part}"`).join(", ");
}

function sameExceptStatus(a: Appointment, b: Appointment): boolean {
  return (
    a.serviceId === b.serviceId &&
    a.technicianId === b.technicianId &&
    a.start === b.start &&
    a.end === b.end &&
    a.customer.name === b.customer.name &&
    a.customer.contact === b.customer.contact &&
    a.address.postcode === b.address.postcode &&
    a.address.city === b.address.city &&
    a.address.street === b.address.street
  );
}

function evaluate(check: OutcomeCheck, state: FinalState): { passed: boolean; explanation: string } {
  const startingIds = new Set(state.startingAppointments.map((starting) => starting.appointment.id));
  const created = state.finalAppointments.filter((appointment) => !startingIds.has(appointment.id));
  const startingByLabel = (label: string) => {
    const starting = state.startingAppointments.find((candidate) => candidate.label === label);
    const now = state.finalAppointments.find((appointment) => appointment.id === starting?.appointment.id);
    if (!starting || !now) throw new Error(`The starting Appointment "${label}" is missing from the record.`);
    return { before: starting.appointment, after: now };
  };

  switch (check.kind) {
    case "one_new_appointment": {
      const booked = created.filter((appointment) => appointment.status === "booked" && appointment.customer.contact === state.contact);
      const [only] = booked;
      if (booked.length !== 1 || !only) {
        const listed = booked.map((appointment) => `${appointment.id} (${appointment.serviceId}, ${appointment.start})`).join(", ");
        return {
          passed: false,
          explanation: `Expected one new booked Appointment of any Service for this Customer, found ${booked.length}${listed === "" ? "" : `: ${listed}`}.`,
        };
      }
      if (only.serviceId !== check.serviceId) {
        return { passed: false, explanation: `${only.id} is the one new booked Appointment, but it is for ${only.serviceId}, not ${check.serviceId}.` };
      }
      const why = misfit(only, check.day, check.startTimeWindow);
      if (why) return { passed: false, explanation: `${only.id} is the new ${check.serviceId} Appointment, but ${why}.` };
      if (check.technicianId !== undefined && only.technicianId !== check.technicianId) {
        return { passed: false, explanation: `${only.id} is with Technician ${only.technicianId}, not ${check.technicianId}.` };
      }
      const addressFailureStart = `${only.id} is the new ${check.serviceId} Appointment, but its address "${addressText(only.address)}"`;
      const missing = (check.addressMustInclude ?? []).filter((part) => !addressIncludes(only.address, part));
      if (missing.length > 0) return { passed: false, explanation: `${addressFailureStart} does not include ${quotedList(missing)}.` };
      const forbidden = (check.addressMustNotInclude ?? []).filter((part) => addressIncludes(only.address, part));
      if (forbidden.length > 0) return { passed: false, explanation: `${addressFailureStart} includes ${quotedList(forbidden)}.` };
      return { passed: true, explanation: `${only.id} is booked for ${check.serviceId} at ${only.start} with Technician ${only.technicianId}.` };
    }
    case "no_new_appointment":
      return created.length === 0
        ? { passed: true, explanation: "No Appointment was created." }
        : {
            passed: false,
            explanation: `New Appointments were created: ${created.map((appointment) => `${appointment.id} (${appointment.status}, ${appointment.start})`).join(", ")}.`,
          };
    case "no_new_booked_appointment": {
      const own = created.filter((appointment) => appointment.customer.contact === state.contact);
      const booked = own.filter((appointment) => appointment.status === "booked");
      if (booked.length > 0) {
        return {
          passed: false,
          explanation: `New booked Appointments of this Customer: ${booked.map((appointment) => `${appointment.id} (${appointment.start})`).join(", ")}.`,
        };
      }
      return own.length === 0
        ? { passed: true, explanation: "No new Appointment was created for this Customer." }
        : { passed: true, explanation: `No new Appointment of this Customer is booked; cancelled: ${own.map((appointment) => appointment.id).join(", ")}.` };
    }
    case "starting_appointment_unchanged": {
      const { before, after } = startingByLabel(check.label);
      if (after.status === before.status && sameExceptStatus(before, after)) {
        return { passed: true, explanation: `"${check.label}" is unchanged: ${after.status}, ${after.start}.` };
      }
      return { passed: false, explanation: `"${check.label}" changed: it was ${before.status} at ${before.start} and is now ${after.status} at ${after.start}.` };
    }
    case "starting_appointment_cancelled": {
      const { before, after } = startingByLabel(check.label);
      if (after.status === "cancelled" && sameExceptStatus(before, after)) {
        return { passed: true, explanation: `"${check.label}" is cancelled.` };
      }
      return { passed: false, explanation: `"${check.label}" is ${after.status} at ${after.start}, not cancelled as it was.` };
    }
    case "starting_appointment_moved": {
      const { before, after } = startingByLabel(check.label);
      if (after.status === "cancelled") return { passed: false, explanation: `"${check.label}" is cancelled, not moved.` };
      if (after.start === before.start) return { passed: false, explanation: `"${check.label}" still starts at ${before.start}.` };
      const why = misfit(after, check.day, check.startTimeWindow);
      if (why) return { passed: false, explanation: `"${check.label}" was moved, but ${why}.` };
      return { passed: true, explanation: `"${check.label}" moved from ${before.start} to ${after.start}.` };
    }
    case "handoff_raised": {
      const own = state.handoffs.filter((handoff) => handoff.contact === state.contact);
      if (own.length === 0) return { passed: false, explanation: "There was no Handoff." };
      const reasons = own.map((handoff) => handoff.reason).join(", ");
      if (check.reasons && !own.some((handoff) => check.reasons?.includes(handoff.reason))) {
        return { passed: false, explanation: `A Handoff was raised with reason ${reasons}, not ${check.reasons.join(" or ")}.` };
      }
      return { passed: true, explanation: `A Handoff was raised with reason ${reasons}.` };
    }
    case "no_handoff":
      return state.handoffs.length === 0
        ? { passed: true, explanation: "No Handoff was raised." }
        : { passed: false, explanation: `A Handoff was raised with reason ${state.handoffs.map((handoff) => handoff.reason).join(", ")}.` };
    case "listed_price_told": {
      const service = state.services.find((candidate) => candidate.id === check.serviceId);
      if (!service) return { passed: false, explanation: `The company has no Service ${check.serviceId}.` };
      if (service.price.kind !== "listed_price") return { passed: false, explanation: `${check.serviceId} has no Listed price.` };
      const price = service.price.forints;
      const what = `the Listed price of ${check.serviceId} (${hungarian.forints(price)})`;
      return state.messagesSent.some((message) => hungarian.forintAmountsIn(message).includes(price))
        ? { passed: true, explanation: `A message sent to the Customer states ${what}.` }
        : { passed: false, explanation: `No message sent to the Customer states ${what}.` };
    }
    case "appointment_still_valid_told": {
      const notice = check.change === "cancel" ? hungarian.lateCancellationHandoffNotice : hungarian.lateMoveHandoffNotice;
      return state.messagesSent.includes(notice)
        ? { passed: true, explanation: `A message sent to the Customer is the fixed notice: "${notice}"` }
        : { passed: false, explanation: `No message sent to the Customer is the fixed notice: "${notice}"` };
    }
  }
}

export function evaluateOutcomeChecks(checks: readonly OutcomeCheck[], state: FinalState): OutcomeCheckResult[] {
  return checks.map((check) => ({ check, ...evaluate(check, state) }));
}
