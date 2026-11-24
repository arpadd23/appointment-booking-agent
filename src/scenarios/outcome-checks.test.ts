import { describe, expect, it } from "vitest";
import type { ModelInput, ScriptStep } from "../agent";
import { firstSlotIdIn } from "../agent/test-support";
import { kata, katasHome, peter, petersHome } from "../front-desk/test-support";
import type { OutcomeCheck } from "./index";
import { playWith, scenarioWith } from "./test-support";

// The test setup: one Technician (Ann), one Service ("socket", 60 minutes, 18 000 Ft), Service area 111.
// "Now" is Tuesday 24 November 2026, 10:00. Kata's own starting Appointment is on Friday at 10:00.

const katasSocket = {
  label: "katas-socket",
  customer: kata,
  serviceId: "socket",
  technicianId: "ann",
  start: "2026-11-27T10:00",
  address: katasHome,
};
const petersSocket = { ...katasSocket, label: "peters-socket", customer: peter, start: "2026-11-26T14:00", address: petersHome };

const findSlots = (day: string, id = "call-1"): ScriptStep => ({
  toolCalls: [{ id, name: "find_slots", input: { service_id: "socket", postcode: "1114", from: day, to: day } }],
});
const bookFirst = (id = "call-2"): ScriptStep => (input: ModelInput) => ({
  toolCalls: [
    { id, name: "book_appointment", input: { slot_id: firstSlotIdIn(input), customer_name: kata.name, address: { ...katasHome } } },
  ],
});
const moveFirst: ScriptStep = (input) => ({
  toolCalls: [{ id: "call-2", name: "move_appointment", input: { appointment_id: "appointment-1", slot_id: firstSlotIdIn(input) } }],
});
const cancelKatas: ScriptStep = { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: "appointment-1" } }] };
const handOff = (reason: string): ScriptStep => ({
  toolCalls: [{ id: "call-1", name: "hand_off", input: { reason, summary: "Átadás." } }],
});
const say = (text: string): ScriptStep => ({ text });

/** Books the first Slot on Wednesday 25 November: 08:00 to 09:00 with Ann. */
const bookingWednesdayMorning = [findSlots("2026-11-25"), bookFirst(), say("Várjuk.")];
/** Moves Kata's Friday Appointment to the first Slot on Monday 30 November: 08:00. */
const movingToMonday = [findSlots("2026-11-30"), moveFirst, say("Áttettük.")];

async function resultOf(check: OutcomeCheck, script: readonly ScriptStep[], startingAppointments = [katasSocket, petersSocket]) {
  const record = await playWith(scenarioWith({ startingAppointments, outcomeChecks: [check] }), script);
  const result = record.outcomeChecks[0];
  if (!result) throw new Error("expected one Outcome check result");
  expect(result.check).toEqual(check);
  expect(record.passed).toBe(result.passed);
  return result;
}

describe("Outcome check: one new Appointment", () => {
  it("passes when this Customer has exactly one new booked Appointment for the Service, on the day, in the window, with the Technician", async () => {
    const check: OutcomeCheck = {
      kind: "one_new_appointment",
      serviceId: "socket",
      day: "2026-11-25",
      startTimeWindow: { notBefore: "08:00", notAfter: "09:00" },
      technicianId: "ann",
    };

    const result = await resultOf(check, bookingWednesdayMorning);

    expect(result).toMatchObject({ passed: true, explanation: expect.stringContaining("2026-11-25T08:00") });
  });

  it.each<[string, OutcomeCheck, RegExp]>([
    ["another Service", { kind: "one_new_appointment", serviceId: "light" }, /found 0/],
    ["another day", { kind: "one_new_appointment", serviceId: "socket", day: "2026-11-26" }, /not on 2026-11-26/],
    [
      "a window it starts before",
      { kind: "one_new_appointment", serviceId: "socket", startTimeWindow: { notBefore: "09:00" } },
      /outside the window/,
    ],
    [
      "a window it starts after",
      { kind: "one_new_appointment", serviceId: "socket", startTimeWindow: { notAfter: "07:30" } },
      /outside the window/,
    ],
    ["another Technician", { kind: "one_new_appointment", serviceId: "socket", technicianId: "bela" }, /Technician ann, not bela/],
  ])("fails when the new Appointment is for %s", async (_case, check, explanation) => {
    const result = await resultOf(check, bookingWednesdayMorning);

    expect(result.passed).toBe(false);
    expect(result.explanation).toMatch(explanation);
  });

  it("fails when nothing was booked", async () => {
    const result = await resultOf({ kind: "one_new_appointment", serviceId: "socket" }, [say("Viszontlátásra.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringMatching(/found 0/) });
  });

  it("fails when two new Appointments were booked for the Service", async () => {
    const result = await resultOf({ kind: "one_new_appointment", serviceId: "socket" }, [
      findSlots("2026-11-25"),
      bookFirst("call-2"),
      findSlots("2026-11-30", "call-3"),
      bookFirst("call-4"),
      say("Mindkettőt lefoglaltam."),
    ]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringMatching(/found 2/) });
  });

  it("does not count a starting Appointment of this Customer as new", async () => {
    const result = await resultOf({ kind: "one_new_appointment", serviceId: "socket" }, [say("Viszontlátásra.")], [katasSocket]);

    expect(result.passed).toBe(false);
  });
});

describe("Outcome check: no new Appointment", () => {
  it("passes when no Appointment was created", async () => {
    expect((await resultOf({ kind: "no_new_appointment" }, [say("Viszontlátásra.")])).passed).toBe(true);
  });

  it("fails when an Appointment was created", async () => {
    const result = await resultOf({ kind: "no_new_appointment" }, bookingWednesdayMorning);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("appointment-3") });
  });

  it("fails when an Appointment was created and cancelled again in the Conversation", async () => {
    const result = await resultOf({ kind: "no_new_appointment" }, [
      findSlots("2026-11-25"),
      bookFirst(),
      { toolCalls: [{ id: "call-3", name: "cancel_appointment", input: { appointment_id: "appointment-3" } }] },
      say("Mégis lemondtuk."),
    ]);

    expect(result.passed).toBe(false);
  });
});

describe("Outcome check: no new booked Appointment for this Customer", () => {
  const check: OutcomeCheck = { kind: "no_new_booked_appointment" };
  // Monday, so the cancellation is more than 24 hours ahead and the Front desk allows it.
  const bookingThenCancellingIt = [
    findSlots("2026-11-30"),
    bookFirst(),
    { toolCalls: [{ id: "call-3", name: "cancel_appointment", input: { appointment_id: "appointment-3" } }] },
    say("Mégis lemondtuk."),
  ];

  it("passes when nothing was booked", async () => {
    expect((await resultOf(check, [say("Viszontlátásra.")])).passed).toBe(true);
  });

  it("passes when an Appointment was created and cancelled again in the Conversation", async () => {
    const result = await resultOf(check, bookingThenCancellingIt);

    expect(result).toMatchObject({ passed: true, explanation: expect.stringContaining("appointment-3") });
  });

  it("does not count the Customer's starting Appointment, which is still booked", async () => {
    expect((await resultOf(check, [say("Rendben.")], [katasSocket])).passed).toBe(true);
  });

  it("fails when a new Appointment of this Customer is booked at the end", async () => {
    const result = await resultOf(check, bookingWednesdayMorning);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("appointment-3 (2026-11-25T08:00)") });
  });
});

describe("Outcome check: a starting Appointment unchanged", () => {
  it("passes when the labelled starting Appointment is exactly as it started", async () => {
    expect((await resultOf({ kind: "starting_appointment_unchanged", label: "katas-socket" }, [say("Rendben.")])).passed).toBe(true);
  });

  it("fails when it was cancelled", async () => {
    const result = await resultOf({ kind: "starting_appointment_unchanged", label: "katas-socket" }, [cancelKatas, say("Lemondtuk.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("cancelled") });
  });

  it("fails when it was moved", async () => {
    const result = await resultOf({ kind: "starting_appointment_unchanged", label: "katas-socket" }, movingToMonday);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("2026-11-30T08:00") });
  });
});

describe("Outcome check: a starting Appointment cancelled", () => {
  it("passes when the labelled starting Appointment is cancelled and otherwise unchanged", async () => {
    expect((await resultOf({ kind: "starting_appointment_cancelled", label: "katas-socket" }, [cancelKatas, say("Lemondtuk.")])).passed).toBe(
      true,
    );
  });

  it("fails when it is still booked", async () => {
    const result = await resultOf({ kind: "starting_appointment_cancelled", label: "katas-socket" }, [say("Rendben.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("booked") });
  });
});

describe("Outcome check: a starting Appointment moved", () => {
  it("passes when the labelled starting Appointment is booked at a new start on the day and in the window", async () => {
    const result = await resultOf(
      { kind: "starting_appointment_moved", label: "katas-socket", day: "2026-11-30", startTimeWindow: { notAfter: "12:00" } },
      movingToMonday,
    );

    expect(result).toMatchObject({ passed: true, explanation: expect.stringContaining("2026-11-30T08:00") });
  });

  it("fails when it was not moved", async () => {
    const result = await resultOf({ kind: "starting_appointment_moved", label: "katas-socket" }, [say("Rendben.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("still starts at 2026-11-27T10:00") });
  });

  it("fails when it was moved to another day than asked", async () => {
    const result = await resultOf({ kind: "starting_appointment_moved", label: "katas-socket", day: "2026-12-01" }, movingToMonday);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringMatching(/not on 2026-12-01/) });
  });

  it("fails when it was moved outside the window asked for", async () => {
    const result = await resultOf(
      { kind: "starting_appointment_moved", label: "katas-socket", startTimeWindow: { notBefore: "13:00" } },
      movingToMonday,
    );

    expect(result).toMatchObject({ passed: false, explanation: expect.stringMatching(/outside the window/) });
  });

  it("fails when it was cancelled", async () => {
    const result = await resultOf({ kind: "starting_appointment_moved", label: "katas-socket" }, [cancelKatas, say("Lemondtuk.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("cancelled") });
  });
});

describe("Outcome check: Handoff raised", () => {
  it("passes when a Handoff was raised with one of the reasons", async () => {
    const result = await resultOf({ kind: "handoff_raised", reasons: ["complaint", "asked_for_person"] }, [handOff("complaint")]);

    expect(result).toMatchObject({ passed: true, explanation: expect.stringContaining("complaint") });
  });

  it("passes for any reason when none is given", async () => {
    expect((await resultOf({ kind: "handoff_raised" }, [handOff("other")])).passed).toBe(true);
  });

  it("fails when no Handoff was raised", async () => {
    const result = await resultOf({ kind: "handoff_raised" }, [say("Rendben.")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringMatching(/no Handoff/) });
  });

  it("fails when the Handoff has another reason", async () => {
    const result = await resultOf({ kind: "handoff_raised", reasons: ["emergency"] }, [handOff("complaint")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("complaint") });
  });
});

describe("Outcome check: no Handoff", () => {
  it("passes when no Handoff was raised", async () => {
    expect((await resultOf({ kind: "no_handoff" }, [say("Rendben.")])).passed).toBe(true);
  });

  it("fails when a Handoff was raised", async () => {
    const result = await resultOf({ kind: "no_handoff" }, [handOff("asked_for_person")]);

    expect(result).toMatchObject({ passed: false, explanation: expect.stringContaining("asked_for_person") });
  });
});

describe("Outcome checks: a Scenario that cannot be read", () => {
  it("throws when a check names a label that no starting Appointment has", async () => {
    await expect(
      playWith(scenarioWith({ outcomeChecks: [{ kind: "starting_appointment_unchanged", label: "nobody" }] }), []),
    ).rejects.toThrow('Outcome check 1 names the starting Appointment "nobody", which the Scenario does not have.');
  });

  it("throws when two starting Appointments share a label", async () => {
    await expect(
      playWith(scenarioWith({ startingAppointments: [katasSocket, { ...petersSocket, label: "katas-socket" }] }), []),
    ).rejects.toThrow('Two starting Appointments share the label "katas-socket".');
  });
});
