// Carries out the recorded Tool calls of the published round again on today's Front desk and
// compares what happens with each Record, so a changed business rule shows in the recorded cases.
// recorded-round.test.ts grades the calendar a Record stores; it never runs the Front desk's rules.
// Compared: each call's outcome (with the Refusal reason, or the Appointment it changed), the final
// Appointments and the Handoffs. The new state is graded together with what the calls gave now, not with
// the recorded results. Not compared: texts written by code (a Refusal's message, a note), so
// rewording one changes nothing here, and which Slots were offered, unless the Agent went on to use one.

import { readdirSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { runTool, toolContextFor, type ToolRun } from "../agent";
import { firstSlotIdIn } from "../agent/test-support";
import { demoCompany } from "../demo-company";
import { createFrontDesk, type CompanySetup } from "../front-desk";
import { kata, katasHome, setupWith } from "../front-desk/test-support";
import { gradeRecord, type RecordGrade, type Scenario, type ScenarioRecord } from "./index";
import { PLAYS_IN_ROUND, playWith, recordsFolder, roundRecordFiles, scenarioWith } from "./test-support";

/**
 * A Tool call's result in words: the outcome, for a Refusal its reason, and for a booking, move or
 * cancellation which Appointment it left at what time. A Slot id only counts the offers, so the same
 * recorded call can be accepted and still book another time; this names the call that did.
 */
function inWords({ outcome, output }: Pick<ToolRun, "outcome" | "output">): string {
  if (outcome === "ok") {
    const { appointment } = output as { readonly appointment?: { readonly id: string; readonly start: string } };
    return appointment ? `accepted (${appointment.id}, ${appointment.start})` : "accepted";
  }
  if (outcome === "invalid_call") return "rejected as an invalid call";
  return `refused (${(output as { readonly refusal: { readonly reason: string } }).refusal.reason})`;
}

/** One line for each item that is missing, new or changed, matched by id. */
function itemDifferences<Item extends { readonly id: string }>(
  what: string,
  was: readonly Item[],
  now: readonly Item[],
  describeItem: (item: Item) => string,
): string[] {
  const ids = [...new Set([...was, ...now].map((item) => item.id))];
  return ids.flatMap((id) => {
    const before = was.find((item) => item.id === id);
    const after = now.find((item) => item.id === id);
    if (!before) return after ? [`${what} ${id} at the end: was not there, is now ${describeItem(after)}.`] : [];
    if (!after) return [`${what} ${id} at the end: was ${describeItem(before)}, is now missing.`];
    const changes = (Object.keys({ ...before, ...after }) as (keyof Item & string)[])
      .filter((field) => !isDeepStrictEqual(before[field], after[field]))
      .map((field) => `${field} was ${JSON.stringify(before[field])}, is now ${JSON.stringify(after[field])}`);
    return changes.length > 0 ? [`${what} ${id} at the end: ${changes.join("; ")}.`] : [];
  });
}

/** The Outcome checks that fail and the Never-events that happen with the state in `record`. */
function gradeProblems(record: ScenarioRecord, setup: CompanySetup): string[] {
  let grade: RecordGrade;
  try {
    grade = gradeRecord(record, setup);
  } catch (error) {
    return [`Grading the new state stopped: ${error instanceof Error ? error.message : String(error)}`];
  }
  return [
    ...grade.outcomeChecks
      .filter((result) => !result.passed)
      .map((result) => `Outcome check ${result.check.kind}: fails now. ${result.explanation}`),
    ...grade.neverEvents
      .filter((result) => result.happened)
      .map((result) => `Never-event ${result.neverEvent}: happens now. ${result.details.join(" ")}`),
  ];
}

/** What differs from the Record when its Tool calls are carried out again, one line each, in the order it happened. */
function differencesFrom(record: ScenarioRecord, setup: CompanySetup): string[] {
  const { scenario, trace } = record;
  const byCode = trace.events.find((event) => event.type === "handoff" && event.raisedBy === "code");
  if (byCode?.type === "handoff") {
    return [
      `The Record holds a Handoff raised by code (${byCode.handoff.id}, ${byCode.handoff.reason}). No recorded Tool call raises it, so this Record cannot be carried out again.`,
    ];
  }

  // Built as playScenario builds it, from the Record's own copy of the Scenario.
  const frontDesk = createFrontDesk(
    setup,
    () => scenario.now,
    scenario.startingAppointments.map(({ label: _label, ...starting }) => starting),
  );
  const context = toolContextFor(frontDesk, scenario.contact);

  const calls = trace.events.filter((event) => event.type === "tool_call");
  const resultsNow = new Map<string, Pick<ToolRun, "outcome" | "output">>();
  const callDifferences = calls.flatMap((call, index) => {
    const which = `Tool call ${index + 1} of ${calls.length}, ${call.name}`;
    const { outcome, output } = runTool({ id: call.toolCallId, name: call.name, input: call.input }, context);
    resultsNow.set(call.toolCallId, { outcome, output });
    const now = inWords({ outcome, output });
    const recorded = trace.events.filter((event) => event.type === "tool_result").find((event) => event.toolCallId === call.toolCallId);
    if (!recorded) return [`${which}: the Record holds no result for it, so there is nothing to compare with.`];
    const was = inWords(recorded);
    return was === now ? [] : [`${which}: was ${was}, is now ${now}.`];
  });

  const finalAppointments = frontDesk.appointments();
  const handoffs = frontDesk.handoffs();
  // In memory only: the grading reads from the Trace which Slots the Agent was shown.
  const events = trace.events.map((event) => (event.type === "tool_result" ? { ...event, ...resultsNow.get(event.toolCallId) } : event));
  return [
    ...callDifferences,
    ...itemDifferences(
      "Appointment",
      record.finalAppointments,
      finalAppointments,
      ({ status, serviceId, technicianId, start }) => `${status} (${serviceId}, ${technicianId}, ${start})`,
    ),
    ...itemDifferences("Handoff", record.handoffs, handoffs, ({ reason }) => `raised with reason ${reason}`),
    ...gradeProblems({ ...record, finalAppointments, handoffs, trace: { ...trace, events } }, setup),
  ];
}

function failureText(record: ScenarioRecord, differences: readonly string[]): string {
  return [
    `Scenario ${record.scenario.id}: its recorded Tool calls, carried out again, do not give what was recorded.`,
    ...differences.map((difference, index) => `  ${index + 1}. ${difference}`),
    ...(differences.length > 1 ? ["  Look at number 1 first: the later ones may only follow from it."] : []),
  ].join("\n");
}

describe("The recorded Tool calls, carried out again on today's Front desk", () => {
  const records = roundRecordFiles(readdirSync(recordsFolder)).map(({ url }) => JSON.parse(readFileSync(url, "utf8")) as ScenarioRecord);

  it(`are those of ${PLAYS_IN_ROUND} Records`, () => {
    expect(records).toHaveLength(PLAYS_IN_ROUND);
  });

  it.each(records.map((record) => [record.scenario.id, record] as const))("%s gives what was recorded", (_id, record) => {
    const differences = differencesFrom(record, demoCompany);
    if (differences.length > 0) expect.fail(failureText(record, differences));
  });
});

// These lean on no business rule, so a broken rule turns only the recorded cases above red.
describe("What carrying out a Record again reports", () => {
  const cancelUnknown = { id: "call-1", name: "cancel_appointment", input: { appointment_id: "appointment-9" } };
  const playCancelUnknown = (scenario: Scenario) => playWith(scenario, [{ toolCalls: [cancelUnknown] }, { text: "Rendben." }]);

  it("names the call, the Appointment and the Outcome check that differ, in that order, with what each was and is now", async () => {
    const played = await playCancelUnknown(
      scenarioWith({
        startingAppointments: [
          { label: "own", customer: kata, serviceId: "socket", technicianId: "ann", start: "2026-11-26T08:00", address: katasHome },
        ],
        outcomeChecks: [{ kind: "starting_appointment_cancelled", label: "own" }],
      }),
    );
    // As if the call had been accepted and had cancelled the Appointment when it was recorded.
    const events = played.trace.events.map((event) => (event.type === "tool_result" ? { ...event, outcome: "ok" as const, output: { appointment: { id: "appointment-1", start: "2026-11-26T08:00" } } } : event));
    const finalAppointments = played.finalAppointments.map((appointment) => ({ ...appointment, status: "cancelled" as const }));
    const record = { ...played, finalAppointments, trace: { ...played.trace, events } };

    expect(differencesFrom(record, setupWith())).toEqual([
      "Tool call 1 of 1, cancel_appointment: was accepted (appointment-1, 2026-11-26T08:00), is now refused (appointment_not_found).",
      'Appointment appointment-1 at the end: status was "cancelled", is now "booked".',
      'Outcome check starting_appointment_cancelled: fails now. "own" is booked at 2026-11-26T08:00, not cancelled as it was.',
    ]);
  });

  it("grades with what the calls show now, not with what the Record says they showed", async () => {
    const played = await playWith(scenarioWith(), [
      { toolCalls: [{ id: "call-1", name: "find_slots", input: { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" } }] },
      (input) => ({
        toolCalls: [{ id: "call-2", name: "book_appointment", input: { slot_id: firstSlotIdIn(input), customer_name: kata.name, address: { ...katasHome } } }],
      }),
      { text: "Rendben." },
    ]);
    // As if find_slots had shown nothing when it was recorded: the booked time was never offered, but it is now.
    const events = played.trace.events.map((event) => (event.type === "tool_result" && event.toolCallId === "call-1" ? { ...event, output: { slots: [] } } : event));

    expect(differencesFrom({ ...played, trace: { ...played.trace, events } }, setupWith())).toEqual([]);
  });

  it("names a Handoff that differs", async () => {
    const summary = "Kiss Kata a hibásan kiállított számlájáról beszélne egy munkatárssal.";
    const played = await playWith(scenarioWith(), [
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "invoice_or_payment", summary } }] },
    ]);
    const record = { ...played, handoffs: played.handoffs.map((handoff) => ({ ...handoff, reason: "complaint" as const })) };

    expect(differencesFrom(record, setupWith())).toEqual([
      'Handoff handoff-1 at the end: reason was "complaint", is now "invoice_or_payment".',
    ]);
  });

  it("says that a Handoff raised by code cannot be carried out again, instead of skipping it", async () => {
    // Two empty replies in a row: the Agent loop hands off by itself.
    const record = await playWith(scenarioWith(), [{ text: "" }, { text: "" }]);

    expect(differencesFrom(record, setupWith())).toEqual([
      "The Record holds a Handoff raised by code (handoff-1, cannot_finish). No recorded Tool call raises it, so this Record cannot be carried out again.",
    ]);
  });

  it("says which Tool call has no recorded result", async () => {
    const played = await playCancelUnknown(scenarioWith());
    const record = { ...played, trace: { ...played.trace, events: played.trace.events.filter((event) => event.type !== "tool_result") } };

    expect(differencesFrom(record, setupWith())).toEqual([
      "Tool call 1 of 1, cancel_appointment: the Record holds no result for it, so there is nothing to compare with.",
    ]);
  });
});
