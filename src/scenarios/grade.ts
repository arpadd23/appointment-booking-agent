// Grading a Play: the Outcome checks and the Never-event audit over the Front desk before and
// after the Conversation. Playing a Scenario grades with it, and so does re-grading a Record.

import type { Trace } from "../agent";
import { createFrontDesk, type Appointment, type CompanySetup, type Handoff, type Service } from "../front-desk";
import { auditNeverEvents } from "./audit";
import { evaluateOutcomeChecks } from "./outcome-checks";
import type { NeverEventResult, OutcomeCheckResult, Scenario, ScenarioRecord } from "./types";

/** What grading a Play found: the Outcome check results, the Never-event results, and whether it passes. */
export type RecordGrade = {
  readonly outcomeChecks: OutcomeCheckResult[];
  readonly neverEvents: NeverEventResult[];
  /** Every Outcome check passed and no Never-event happened. */
  readonly passed: boolean;
};

/** Everything grading reads: the Scenario, the company, and the Front desk before and after. */
export type PlayToGrade = {
  readonly scenario: Scenario;
  readonly setup: CompanySetup;
  /** The company's Services, as listServices gives them. */
  readonly services: readonly Service[];
  readonly startingAppointments: readonly { readonly label: string; readonly appointment: Appointment }[];
  readonly finalAppointments: readonly Appointment[];
  readonly handoffs: readonly Handoff[];
  readonly trace: Trace;
};

/** The contact as the Front desk keeps it: trimmed and lower-cased. */
function normaliseContact(contact: string): string {
  return contact.trim().toLowerCase();
}

/** Deep equality of plain JSON data: the same keys and values, in any key order. */
function samePlainData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aEntries = Object.entries(a);
  const bValues = new Map(Object.entries(b));
  return aEntries.length === bValues.size && aEntries.every(([key, value]) => bValues.has(key) && samePlainData(value, bValues.get(key)));
}

export function gradePlay(play: PlayToGrade): RecordGrade {
  const { scenario, setup, services, startingAppointments, finalAppointments, handoffs, trace } = play;
  const outcomeChecks = evaluateOutcomeChecks(scenario.outcomeChecks, {
    contact: normaliseContact(scenario.contact),
    startingAppointments,
    finalAppointments,
    handoffs,
    services,
    messagesSent: trace.events.flatMap((event) => (event.type === "agent_message" || event.type === "system_message" ? [event.text] : [])),
  });

  const neverEvents = auditNeverEvents({
    setup,
    scenario,
    startingAppointments: startingAppointments.map((starting) => starting.appointment),
    finalAppointments,
    trace,
  });

  return {
    outcomeChecks,
    neverEvents,
    passed: outcomeChecks.every((result) => result.passed) && neverEvents.every((result) => !result.happened),
  };
}

/**
 * Re-grades a Record with the current Outcome checks and Never-event audit, from what the Record
 * holds: its own copy of the Scenario, the Front desk before and after, the Handoffs and the Trace.
 * The setup supplies what the audit needs and a Record does not keep (working hours,
 * qualifications, the gap); it must be the company the Record was played with. Writes nothing.
 * The guard compares only the company view a Record keeps (name, Services, Technician ids and
 * names, Service area), so a setup that differs only in working hours, qualifications or the gap
 * is not caught.
 */
export function gradeRecord(record: ScenarioRecord, setup: CompanySetup): RecordGrade {
  const company = createFrontDesk(setup, () => record.scenario.now).company();
  if (!samePlainData(company, record.company)) {
    throw new Error(`The setup is not the company the Record was played with ("${company.companyName}" against "${record.company.companyName}").`);
  }
  return gradePlay({
    scenario: record.scenario,
    setup,
    services: record.company.services,
    startingAppointments: record.startingAppointments,
    finalAppointments: record.finalAppointments,
    handoffs: record.handoffs,
    trace: record.trace,
  });
}
