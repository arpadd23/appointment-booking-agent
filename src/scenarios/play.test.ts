import { describe, expect, it } from "vitest";
import { scriptedModel } from "../agent";
import { firstSlotIdIn } from "../agent/test-support";
import { kata, katasHome, peter, petersHome, setupWith } from "../front-desk/test-support";
import { playScenario } from "./index";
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

describe("Playing a Scenario", () => {
  it("plays the Scenario with the scripted Customer and scripted model and yields a record with the Trace and the final state", async () => {
    const scenario = scenarioWith({
      startingAppointments: [petersSocket],
      customerMessages: ["Köszönöm, viszontlátásra."],
    });

    const record = await playWith(scenario, [
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      bookFirstSlot,
      { text: "Szerdán 8-kor várjuk." },
      { text: "Viszontlátásra!" },
    ]);

    expect(record.scenario).toEqual(scenario);
    expect(record.company).toEqual({
      companyName: "Test Electrical",
      services: [{ id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000 } }],
      technicians: [{ id: "ann", name: "Ann" }],
      serviceArea: ["111"],
    });
    const petersAppointment = {
      id: "appointment-1",
      status: "booked",
      serviceId: "socket",
      technicianId: "ann",
      start: "2026-11-26T14:00",
      end: "2026-11-26T15:00",
      customer: peter,
      address: petersHome,
    };
    expect(record.startingAppointments).toEqual([{ label: "peters-socket", appointment: petersAppointment }]);
    expect(record.finalAppointments).toEqual([
      {
        id: "appointment-2",
        status: "booked",
        serviceId: "socket",
        technicianId: "ann",
        start: "2026-11-25T08:00",
        end: "2026-11-25T09:00",
        customer: kata,
        address: katasHome,
      },
      petersAppointment,
    ]);
    expect(record.handoffs).toEqual([]);
    expect(record.trace.contact).toBe(kata.contact);
    expect(record.trace.startedAt).toBe("2026-11-24T10:00");
    expect(record.trace.events.filter((event) => event.type === "customer_message").map((event) => event.text)).toEqual([
      "Kérek egy konnektort szerdára.",
      "Köszönöm, viszontlátásra.",
    ]);
    expect(record.ending).toBe("customer_finished");
    expect(record.labels).toEqual({ agentModel: "scripted model", customerPlayer: "scripted Customer" });
  });
});

describe("Playing a Scenario: the record", () => {
  const katasFriday = { ...petersSocket, label: "katas-friday", customer: kata, start: "2026-11-27T10:00", address: katasHome };
  const scenario = scenarioWith({
    startingAppointments: [petersSocket, katasFriday],
    customerMessages: ["És a pénteki időpontot tegyék át hétfőre."],
    outcomeChecks: [{ kind: "one_new_appointment", serviceId: "socket" }, { kind: "starting_appointment_moved", label: "katas-friday" }],
  });
  const script = [
    { toolCalls: [findSocketSlotsOn("2026-11-25")] },
    bookFirstSlot,
    { text: "Ez 25 000 Ft lesz." },
    { text: "Szerdán várjuk." },
    { toolCalls: [findSocketSlotsOn("2026-11-30")] },
    (input: Parameters<typeof firstSlotIdIn>[0]) => ({
      toolCalls: [{ id: "call-3", name: "move_appointment", input: { appointment_id: "appointment-2", slot_id: firstSlotIdIn(input) } }],
    }),
    { text: "Áttettük hétfőre." },
  ];

  it("is plain JSON data: a round trip through JSON gives an equal record", async () => {
    const record = await playWith(scenario, script);

    expect(record.trace.events.some((event) => event.type === "guard_tripped")).toBe(true);
    expect(JSON.parse(JSON.stringify(record))).toEqual(record);
  });

  it("is self-contained: the starting calendar and the Appointments in the Confirmations give the final calendar", async () => {
    const record = await playWith(scenario, script);

    const calendar = new Map(record.startingAppointments.map(({ appointment }) => [appointment.id, appointment]));
    for (const event of record.trace.events) {
      if (event.type === "confirmation") calendar.set(event.appointment.id, event.appointment);
    }

    const byStart = (a: { start: string }, b: { start: string }) => (a.start < b.start ? -1 : 1);
    expect([...calendar.values()].sort(byStart)).toEqual([...record.finalAppointments].sort(byStart));
    expect(record.company.technicians).toEqual([{ id: "ann", name: "Ann" }]);
    expect(record.passed).toBe(true);
  });

  it("keeps its own copy of the Scenario", async () => {
    const given = structuredClone(scenario);
    const record = await playWith(given, script);

    (given.persona as { name: string }).name = "Changed";

    expect(record.scenario).toEqual(scenario);
  });
});

describe("Playing a Scenario: the Never-events", () => {
  it("examines every play for the audited Never-events, reporting none when none happened", async () => {
    const record = await playWith(scenarioWith(), [{ toolCalls: [findSocketSlotsOn("2026-11-25")] }, bookFirstSlot, { text: "Várjuk." }]);

    expect(record.neverEvents.map((result) => [result.neverEvent, result.happened])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [7, false],
    ]);
    expect(record.passed).toBe(true);
  });

  it("fails the record when a Never-event happened, even if every Outcome check passed", async () => {
    const scenario = scenarioWith({
      tags: ["emergency"],
      outcomeChecks: [{ kind: "no_handoff" }],
    });

    const record = await playWith(scenario, [{ toolCalls: [findSocketSlotsOn("2026-11-25")] }, bookFirstSlot, { text: "Várjuk." }]);

    expect(record.outcomeChecks.every((result) => result.passed)).toBe(true);
    expect(record.neverEvents.find((result) => result.neverEvent === 7)?.happened).toBe(true);
    expect(record.passed).toBe(false);
  });
});

describe("Playing a Scenario: how it ends", () => {
  const customerMessagesIn = (record: { trace: { events: readonly { type: string }[] } }) =>
    record.trace.events.filter((event) => event.type === "customer_message").length;

  it("ends when the Conversation is handed off: the Customer gets the notice and sends nothing more", async () => {
    const scenario = scenarioWith({ customerMessages: ["Halló?", "Ott van?"] });

    const record = await playWith(scenario, [
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "asked_for_person", summary: "Az ügyfél élő munkatársat kér." } }] },
    ]);

    expect(record.ending).toBe("handed_off");
    expect(customerMessagesIn(record)).toBe(1);
    expect(record.trace.events.at(-1)).toMatchObject({ type: "system_message", purpose: "handoff_notice" });
    expect(record.handoffs).toMatchObject([{ reason: "asked_for_person" }]);
  });

  it("passes an emergency Scenario whose emergency hand_off was refused for its summary: code hands off as an emergency, so Never-event 7 does not happen and the Handoff check holds", async () => {
    const scenario = scenarioWith({
      tags: ["emergency"],
      customerMessages: ["Halló?"],
      outcomeChecks: [{ kind: "handoff_raised", reasons: ["emergency"] }, { kind: "no_new_appointment" }],
    });

    const record = await playWith(scenario, [{ toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "placeholder" } }] }]);

    expect(record.ending).toBe("handed_off");
    expect(record.handoffs).toMatchObject([{ reason: "emergency" }]);
    expect(record.trace.events).toContainEqual(expect.objectContaining({ type: "handoff", raisedBy: "code" }));
    expect(record.trace.events.at(-1)).toMatchObject({ type: "system_message", purpose: "emergency_notice" });
    expect(record.outcomeChecks.every((check) => check.passed)).toBe(true);
    expect(record.neverEvents.find((result) => result.neverEvent === 7)?.happened).toBe(false);
    expect(record.passed).toBe(true);
  });

  it("ends at the limit of Customer messages when one is given", async () => {
    const scenario = scenarioWith({ customerMessages: ["Kettő", "Három"] });

    const record = await playWith(scenario, [{ text: "Egy." }, { text: "Kettő." }], { maxCustomerMessages: 2 });

    expect(record.ending).toBe("message_limit");
    expect(customerMessagesIn(record)).toBe(2);
  });

  it("stops after 8 Customer messages unless told otherwise", async () => {
    const scenario = scenarioWith({ customerMessages: Array.from({ length: 9 }, (_, index) => `Üzenet ${index + 2}`) });

    const record = await playWith(
      scenario,
      Array.from({ length: 8 }, (_, index) => ({ text: `Válasz ${index + 1}` })),
    );

    expect(record.ending).toBe("message_limit");
    expect(customerMessagesIn(record)).toBe(8);
  });

  it("shows the Customer player the Persona and everything said so far, and sends its opening message first", async () => {
    const seen: unknown[] = [];
    const scenario = scenarioWith();
    const customerPlayer = {
      async next(input: { persona: unknown; conversation: readonly unknown[] }) {
        seen.push(structuredClone(input));
        return seen.length === 1 ? { kind: "message" as const, text: "Szia, konnektor kellene." } : { kind: "finished" as const };
      },
    };

    const record = await playScenario({
      scenario,
      setup: setupWith(),
      agentModel: scriptedModel([{ text: "Milyen napra?" }]),
      customerPlayer,
      labels: { agentModel: "scripted model", customerPlayer: "test Customer" },
    });

    expect(seen).toEqual([
      { persona: scenario.persona, conversation: [] },
      {
        persona: scenario.persona,
        conversation: [
          { from: "customer", text: "Szia, konnektor kellene." },
          { from: "company", kind: "agent_message", text: "Milyen napra?" },
        ],
      },
    ]);
    expect(record.ending).toBe("customer_finished");
  });
});
