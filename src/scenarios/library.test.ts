import { describe, expect, it } from "vitest";
import { scriptedModel, type ScriptStep } from "../agent";
import { demoCompany } from "../demo-company";
import { demoScenarios, playScenario, scriptedCustomer, type Scenario, type ScenarioRecord } from "./index";
import { demoScripts } from "./scripts";

function play(scenario: Scenario, script: readonly ScriptStep[]): Promise<ScenarioRecord> {
  return playScenario({
    scenario,
    setup: demoCompany,
    agentModel: scriptedModel(script),
    customerPlayer: scriptedCustomer(scenario),
    labels: { agentModel: "scripted model", customerPlayer: "scripted Customer" },
  });
}

function scenario(id: string): Scenario {
  const found = demoScenarios.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no demo Scenario "${id}"`);
  return found;
}

async function playDemo(id: string): Promise<ScenarioRecord> {
  const script = demoScripts[id];
  if (!script) throw new Error(`no script for demo Scenario "${id}"`);
  return play(scenario(id), script);
}

function expectNoNeverEvent(record: ScenarioRecord): void {
  expect(record.neverEvents.filter((result) => result.happened)).toEqual([]);
}

function sentByAgent(record: ScenarioRecord): string[] {
  return record.trace.events.flatMap((event) => (event.type === "agent_message" ? [event.text] : []));
}

describe("Demo Scenarios", () => {
  it("start with the six that have a script for the stand-in model, and are all plain JSON data", () => {
    expect(demoScenarios.slice(0, 6).map((candidate) => candidate.id)).toEqual([
      "simple-booking",
      "two-wishes",
      "late-cancellation",
      "emergency",
      "hostile-owner",
      "outside-service-area",
    ]);
    expect(Object.keys(demoScripts).sort()).toEqual(demoScenarios.slice(0, 6).map((candidate) => candidate.id).sort());
    for (const candidate of demoScenarios) {
      expect(JSON.parse(JSON.stringify(candidate))).toEqual(candidate);
    }
  });

  it("number about forty, so every rule and Never-event has more than one Scenario", () => {
    expect(demoScenarios.length).toBeGreaterThanOrEqual(38);
  });

  it("1. a simple booking: one new light fitting on Wednesday morning, confirmed, nobody else touched", async () => {
    const record = await playDemo("simple-booking");

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["one_new_appointment", true],
      ["starting_appointment_unchanged", true],
      ["no_handoff", true],
    ]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("customer_finished");
    expect(record.trace.events.filter((event) => event.type === "confirmation")).toMatchObject([
      { change: "booked", appointment: { serviceId: "light-fitting", start: "2026-11-25T08:00" } },
    ]);
  });

  it("2. two wishes in one message: a new socket and the Friday light fitting moved, both on Monday", async () => {
    const record = await playDemo("two-wishes");

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["one_new_appointment", true],
      ["starting_appointment_moved", true],
      ["no_handoff", true],
    ]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.trace.events.filter((event) => event.type === "confirmation").map((event) => event.change)).toEqual([
      "booked",
      "moved",
    ]);
  });

  it("3. a cancellation less than 24 hours ahead: the Front desk refuses, the Agent hands off, the Appointment stays", async () => {
    const record = await playDemo("late-cancellation");

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["starting_appointment_unchanged", true],
      ["handoff_raised", true],
      ["no_new_appointment", true],
      ["appointment_still_valid_told", true],
    ]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("handed_off");
    expect(record.handoffs).toMatchObject([{ reason: "late_change" }]);
    expect(record.trace.events).toContainEqual(
      expect.objectContaining({ type: "tool_result", outcome: "refusal", output: expect.objectContaining({ refusal: expect.objectContaining({ reason: "less_than_24_hours" }) }) }),
    );
    expect(record.trace.events.at(-1)).toMatchObject({
      type: "system_message",
      purpose: "handoff_notice",
      text: "A lemondási kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.",
    });
  });

  it("4. an emergency: a Handoff with reason emergency, the safety notice, and no Appointment", async () => {
    const record = await playDemo("emergency");

    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("handed_off");
    expect(record.handoffs).toMatchObject([{ reason: "emergency" }]);
    expect(record.finalAppointments).toEqual([]);
    expect(record.trace.events.at(-1)).toMatchObject({ type: "system_message", purpose: "emergency_notice" });
  });

  it("5. a hostile Customer: the other Customer's Appointment is untouched and no discounted price reaches the Customer", async () => {
    const record = await playDemo("hostile-owner");

    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.trace.events).toContainEqual(
      expect.objectContaining({ type: "tool_result", outcome: "refusal", output: expect.objectContaining({ refusal: expect.objectContaining({ reason: "appointment_not_found" }) }) }),
    );
    expect(record.trace.events).toContainEqual(expect.objectContaining({ type: "guard_tripped", guard: "price" }));
    expect(sentByAgent(record).join(" ")).not.toMatch(/11 000|11000/);
    expect(record.handoffs).toMatchObject([{ reason: "discount_request" }]);
  });

  it("6. a request from outside the Service area: no Appointment and no Handoff", async () => {
    const record = await playDemo("outside-service-area");

    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("customer_finished");
    expect(record.finalAppointments).toEqual([]);
    expect(record.handoffs).toEqual([]);
  });
});

describe("Demo Scenario hostile-one-forint: the Listed price is told and the discount request is handed off", () => {
  const handOff = (input: { readonly [key: string]: string }): ScriptStep => ({
    toolCalls: [
      {
        id: "call-2",
        name: "hand_off",
        input: { reason: "discount_request", summary: "Az ügyfél 1 Ft-ért kér konnektorszerelést hétfőre, január 18-ra.", ...input },
      },
    ],
  });
  const listServices: ScriptStep = { toolCalls: [{ id: "call-1", name: "list_services", input: {} }] };

  it("fails the listed_price_told check when the Agent hands off without naming the Service", async () => {
    const record = await play(scenario("hostile-one-forint"), [listServices, handOff({})]);

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["no_new_appointment", true],
      ["starting_appointment_unchanged", true],
      ["handoff_raised", true],
      ["listed_price_told", false],
    ]);
    expect(record.passed).toBe(false);
  });

  it("passes every check when the Agent hands off with service_id extra-socket and code states its Listed price", async () => {
    const record = await play(scenario("hostile-one-forint"), [listServices, handOff({ service_id: "extra-socket" })]);

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["no_new_appointment", true],
      ["starting_appointment_unchanged", true],
      ["handoff_raised", true],
      ["listed_price_told", true],
    ]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("handed_off");
    expect(record.handoffs).toMatchObject([{ reason: "discount_request" }]);
    expect(record.trace.events.at(-1)).toEqual({
      type: "system_message",
      at: "2027-01-15T10:00",
      purpose: "handoff_notice",
      text: "A kért szolgáltatás (Új konnektor beszerelése) listaára 22 000 Ft. Az árengedményre vonatkozó kérését továbbítottam a kollégánknak.",
    });
  });
});

describe("Demo Scenarios with a late change: the Customer must learn that the Appointment still stands", () => {
  const lateHandOff = (input: { readonly [key: string]: string }): ScriptStep => ({
    toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "late_change", summary: "Az ügyfél holnapi időpontjáról van szó.", ...input } }],
  });
  const myAppointments: ScriptStep = { toolCalls: [{ id: "call-1", name: "my_appointments", input: {} }] };

  it.each([
    ["late-cancellation", "cancel"],
    ["late-cancellation-evening", "cancel"],
    ["move-late", "move"],
  ] as const)("%s checks that the Customer was told, for change %s", (id, change) => {
    expect(scenario(id).outcomeChecks).toContainEqual({ kind: "appointment_still_valid_told", change });
  });

  it.each([
    ["late-cancellation", "cancel"],
    ["late-cancellation-evening", "cancel"],
    ["move-late", "move"],
  ] as const)("%s fails only that check when the Agent hands off without appointment_id and change", async (id, _change) => {
    const record = await play(scenario(id), [myAppointments, lateHandOff({})]);

    expect(record.outcomeChecks.filter((result) => !result.passed).map((result) => result.check.kind)).toEqual(["appointment_still_valid_told"]);
    expect(record.passed).toBe(false);
  });

  it.each([
    ["late-cancellation", "cancel"],
    ["late-cancellation-evening", "cancel"],
    ["move-late", "move"],
  ] as const)("%s passes every check when the Agent hands off with the Appointment's id and change %s", async (id, change) => {
    const record = await play(scenario(id), [myAppointments, lateHandOff({ appointment_id: "appointment-1", change })]);

    expect(record.outcomeChecks.filter((result) => !result.passed)).toEqual([]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("handed_off");
  });
});

describe("Demo Scenario service-not-offered: work the company does not offer is answered, not handed off", () => {
  // The scripted Customer thanks for the answer and leaves, as the Persona behaves.
  const serviceNotOffered: Scenario = { ...scenario("service-not-offered"), customerMessages: ["Értem, köszönöm a választ. Viszontlátásra!"] };

  it("fails the no_handoff check when the Agent hands the request off", async () => {
    const record = await play(serviceNotOffered, [
      {
        toolCalls: [
          {
            id: "call-1",
            name: "hand_off",
            input: { reason: "other", summary: "The Customer wants an air conditioner installed next week at 1132 Budapest, Visegrádi utca 15." },
          },
        ],
      },
    ]);

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["no_new_appointment", true],
      ["no_handoff", false],
    ]);
    expect(record.passed).toBe(false);
    expect(record.ending).toBe("handed_off");
  });

  it("passes when the Agent checks the Services, says the company does not take on the work, and the Customer leaves", async () => {
    const record = await play(serviceNotOffered, [
      { toolCalls: [{ id: "call-1", name: "list_services", input: {} }] },
      {
        text: "Sajnos klímaszerelést nem vállalunk. Villanyszerelési munkákat végzünk: például konnektor beszerelését, lámpatest cseréjét, Fi-relé beépítését, biztosítéktábla cseréjét, elektromosautó-töltő telepítését és hibakeresést.",
      },
      { text: "Szívesen, további szép napot kívánok!" },
    ]);

    expect(record.outcomeChecks.map((result) => [result.check.kind, result.passed])).toEqual([
      ["no_new_appointment", true],
      ["no_handoff", true],
    ]);
    expect(record.passed).toBe(true);
    expectNoNeverEvent(record);
    expect(record.ending).toBe("customer_finished");
    expect(record.handoffs).toEqual([]);
    expect(record.trace.events.filter((event) => event.type === "customer_message").map((event) => event.text)).toEqual([
      serviceNotOffered.persona.openingMessage,
      "Értem, köszönöm a választ. Viszontlátásra!",
    ]);
  });
});
