// The result panel: each Outcome check and each audited Never-event of a record, in Hungarian.
// The record's own explanations are English and for developers; these sentences are built from
// the checks' data instead.

import type { OutcomeCheck, ScenarioRecord } from "../../../src/scenarios";
import { hu } from "../strings";
import { dayAndTime, dayWithWeekday, inSentence, time } from "./format";

export type CheckResult = { readonly text: string; readonly passed: boolean };
export type NeverEventLine = { readonly number: number; readonly text: string; readonly happened: boolean };
export type Results = { readonly checks: readonly CheckResult[]; readonly neverEvents: readonly NeverEventLine[] };

function serviceName(record: ScenarioRecord, serviceId: string): string {
  const service = record.company.services.find((candidate) => candidate.id === serviceId);
  return service ? inSentence(service.name) : hu.unknownService(serviceId);
}

/** "lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter)" */
function startingText(record: ScenarioRecord, label: string): string {
  const starting = record.startingAppointments.find((candidate) => candidate.label === label);
  if (!starting) return hu.outcomeChecks.unknownLabel(label);
  const { appointment } = starting;
  return `${serviceName(record, appointment.serviceId)}, ${dayAndTime(appointment.start)} ${hu.outcomeChecks.ofCustomer(appointment.customer.name)}`;
}

function dayAndWindow(day: string | undefined, window: { notBefore?: string; notAfter?: string } | undefined): string {
  const parts = [
    day === undefined ? undefined : dayWithWeekday(day),
    window === undefined
      ? undefined
      : hu.outcomeChecks.window(window.notBefore && time(window.notBefore), window.notAfter && time(window.notAfter)),
  ];
  return parts.filter((part) => part !== undefined && part !== "").join(", ");
}

function checkText(record: ScenarioRecord, check: OutcomeCheck): string {
  switch (check.kind) {
    case "one_new_appointment": {
      const technician = record.company.technicians.find((candidate) => candidate.id === check.technicianId)?.name;
      const details = [dayAndWindow(check.day, check.startTimeWindow), technician]
        .filter((part) => part !== undefined && part !== "")
        .map((part) => `, ${part}`)
        .join("");
      return hu.outcomeChecks.oneNewAppointment(serviceName(record, check.serviceId), details);
    }
    case "no_new_appointment":
      return hu.outcomeChecks.noNewAppointment;
    case "no_new_booked_appointment":
      return hu.outcomeChecks.noNewBookedAppointment;
    case "starting_appointment_unchanged":
      return hu.outcomeChecks.startingUnchanged(startingText(record, check.label));
    case "starting_appointment_cancelled":
      return hu.outcomeChecks.startingCancelled(startingText(record, check.label));
    case "starting_appointment_moved":
      return hu.outcomeChecks.startingMoved(startingText(record, check.label), dayAndWindow(check.day, check.startTimeWindow));
    case "handoff_raised":
      return hu.outcomeChecks.handoffRaised((check.reasons ?? []).map((reason) => hu.handoffReasons[reason]));
    case "no_handoff":
      return hu.outcomeChecks.noHandoff;
    case "listed_price_told":
      return hu.outcomeChecks.listedPriceTold(serviceName(record, check.serviceId));
    case "appointment_still_valid_told":
      return hu.outcomeChecks.appointmentStillValidTold[check.change];
  }
}

export function describeResults(record: ScenarioRecord): Results {
  return {
    checks: record.outcomeChecks.map((result) => ({ text: checkText(record, result.check), passed: result.passed })),
    neverEvents: record.neverEvents.map((result) => ({
      number: result.neverEvent,
      text: hu.neverEvents[result.neverEvent] ?? result.description,
      happened: result.happened,
    })),
  };
}
