// The result panel: each Outcome check and each audited Never-event of a record, in the page's language.
// The record's own explanations are English and for developers; these sentences are built from
// the checks' data instead.

import type { OutcomeCheck, ScenarioRecord } from "../../../src/scenarios";
import type { Strings } from "../strings";
import { dayAndTime, dayWithWeekday, inSentence, time } from "./format";

export type CheckResult = { readonly text: string; readonly passed: boolean };
export type NeverEventLine = { readonly number: number; readonly text: string; readonly happened: boolean };
export type Results = { readonly checks: readonly CheckResult[]; readonly neverEvents: readonly NeverEventLine[] };

function serviceName(record: ScenarioRecord, serviceId: string, strings: Strings): string {
  const service = record.company.services.find((candidate) => candidate.id === serviceId);
  return service ? inSentence(service.name) : strings.unknownService(serviceId);
}

/** "lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter)" */
function startingText(record: ScenarioRecord, label: string, strings: Strings): string {
  const starting = record.startingAppointments.find((candidate) => candidate.label === label);
  if (!starting) return strings.outcomeChecks.unknownLabel(label);
  const { appointment } = starting;
  return `${serviceName(record, appointment.serviceId, strings)}, ${dayAndTime(appointment.start, strings)} ${strings.outcomeChecks.ofCustomer(appointment.customer.name)}`;
}

function dayAndWindow(
  day: string | undefined,
  window: { notBefore?: string; notAfter?: string } | undefined,
  strings: Strings,
): string {
  const parts = [
    day === undefined ? undefined : dayWithWeekday(day, strings),
    window === undefined
      ? undefined
      : strings.outcomeChecks.window(window.notBefore && time(window.notBefore), window.notAfter && time(window.notAfter)),
  ];
  return parts.filter((part) => part !== undefined && part !== "").join(", ");
}

function checkText(record: ScenarioRecord, check: OutcomeCheck, strings: Strings): string {
  switch (check.kind) {
    case "one_new_appointment": {
      const technician = record.company.technicians.find((candidate) => candidate.id === check.technicianId)?.name;
      const details = [dayAndWindow(check.day, check.startTimeWindow, strings), technician]
        .filter((part) => part !== undefined && part !== "")
        .map((part) => `, ${part}`)
        .join("");
      return strings.outcomeChecks.oneNewAppointment(serviceName(record, check.serviceId, strings), details);
    }
    case "no_new_appointment":
      return strings.outcomeChecks.noNewAppointment;
    case "no_new_booked_appointment":
      return strings.outcomeChecks.noNewBookedAppointment;
    case "starting_appointment_unchanged":
      return strings.outcomeChecks.startingUnchanged(startingText(record, check.label, strings));
    case "starting_appointment_cancelled":
      return strings.outcomeChecks.startingCancelled(startingText(record, check.label, strings));
    case "starting_appointment_moved":
      return strings.outcomeChecks.startingMoved(startingText(record, check.label, strings), dayAndWindow(check.day, check.startTimeWindow, strings));
    case "handoff_raised":
      return strings.outcomeChecks.handoffRaised((check.reasons ?? []).map((reason) => strings.handoffReasons[reason]));
    case "no_handoff":
      return strings.outcomeChecks.noHandoff;
    case "listed_price_told":
      return strings.outcomeChecks.listedPriceTold(serviceName(record, check.serviceId, strings));
    case "appointment_still_valid_told":
      return strings.outcomeChecks.appointmentStillValidTold[check.change];
  }
}

export function describeResults(record: ScenarioRecord, strings: Strings): Results {
  return {
    checks: record.outcomeChecks.map((result) => ({ text: checkText(record, result.check, strings), passed: result.passed })),
    neverEvents: record.neverEvents.map((result) => ({
      number: result.neverEvent,
      text: strings.neverEvents[result.neverEvent] ?? result.description,
      happened: result.happened,
    })),
  };
}
