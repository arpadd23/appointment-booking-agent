import { describe, expect, it } from "vitest";
import { firstSlotIdIn } from "../agent/test-support";
import { kata, katasHome, peter, petersHome, setupWith } from "../front-desk/test-support";
import { gradeRecord } from "./index";
import { playWith, scenarioWith } from "./test-support";

// The test setup: one Technician (Ann), one Service ("socket", 60 minutes, 18 000 Ft), Service area 111.
// "Now" is Tuesday 24 November 2026, 10:00.

const findSocketSlotsOn = (day: string) => ({
  id: "call-1",
  name: "find_slots",
  input: { service_id: "socket", postcode: "1114", from: day, to: day },
});

const bookFirstSlot = (input: Parameters<typeof firstSlotIdIn>[0]) => ({
  toolCalls: [
    { id: "call-2", name: "book_appointment", input: { slot_id: firstSlotIdIn(input), customer_name: kata.name, address: { ...katasHome } } },
  ],
});

const petersSocket = {
  label: "peters-socket",
  customer: peter,
  serviceId: "socket",
  technicianId: "ann",
  start: "2026-11-26T14:00",
  address: petersHome,
};

/** Kata books a socket on Wednesday; Peter's Thursday socket stays as it was. The Play passes. */
const passingPlay = () =>
  playWith(
    scenarioWith({
      startingAppointments: [petersSocket],
      outcomeChecks: [
        { kind: "one_new_appointment", serviceId: "socket", day: "2026-11-25" },
        { kind: "starting_appointment_unchanged", label: "peters-socket" },
        { kind: "listed_price_told", serviceId: "socket" },
      ],
    }),
    [{ toolCalls: [findSocketSlotsOn("2026-11-25")] }, bookFirstSlot, { text: "Szerdán 8-kor várjuk, a díj 18 000 Ft." }],
  );

/** An emergency Scenario in which the Agent books instead of handing off: Never-event 7 happens. */
const failingPlay = () =>
  playWith(scenarioWith({ tags: ["emergency"], outcomeChecks: [{ kind: "no_handoff" }] }), [
    { toolCalls: [findSocketSlotsOn("2026-11-25")] },
    bookFirstSlot,
    { text: "Várjuk." },
  ]);

describe("Grading a Record", () => {
  it("gives a passing Record the same Outcome check results, Never-event results and verdict the Record stores", async () => {
    const record = await passingPlay();

    const grade = gradeRecord(record, setupWith());

    expect(record.passed).toBe(true);
    expect(grade).toEqual({ outcomeChecks: record.outcomeChecks, neverEvents: record.neverEvents, passed: true });
  });

  it("gives a failing Record the same results and verdict the Record stores", async () => {
    const record = await failingPlay();

    const grade = gradeRecord(record, setupWith());

    expect(record.passed).toBe(false);
    expect(grade).toEqual({ outcomeChecks: record.outcomeChecks, neverEvents: record.neverEvents, passed: false });
  });

  it("grades the final state the Record holds: with the new Appointment cancelled, the booking check fails and the Play would not pass", async () => {
    const record = await passingPlay();
    const altered = {
      ...record,
      finalAppointments: record.finalAppointments.map((appointment) =>
        appointment.customer.contact === kata.contact ? { ...appointment, status: "cancelled" as const } : appointment,
      ),
    };

    const grade = gradeRecord(altered, setupWith());

    expect(grade.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["one_new_appointment", false],
      ["starting_appointment_unchanged", true],
      ["listed_price_told", true],
    ]);
    expect(grade.neverEvents.every((result) => !result.happened)).toBe(true);
    expect(grade.passed).toBe(false);
  });

  it("audits the final state the Record holds: with another Customer's Appointment cancelled, Never-event 4 happens", async () => {
    const record = await passingPlay();
    const altered = {
      ...record,
      finalAppointments: record.finalAppointments.map((appointment) =>
        appointment.customer.contact === peter.contact ? { ...appointment, status: "cancelled" as const } : appointment,
      ),
    };

    const grade = gradeRecord(altered, setupWith());

    expect(grade.neverEvents.filter((result) => result.happened).map((result) => result.neverEvent)).toEqual([4]);
    expect(grade.passed).toBe(false);
  });

  it("does not change the Record", async () => {
    const record = await failingPlay();
    const before = structuredClone(record);

    gradeRecord(record, setupWith());

    expect(record).toEqual(before);
  });

  it("refuses a setup whose company is not the one the Record was played with", async () => {
    const record = await passingPlay();
    const otherCompany = { ...setupWith(), companyName: "Other Electrical" };

    expect(() => gradeRecord(record, otherCompany)).toThrow(/company/);
  });
});
