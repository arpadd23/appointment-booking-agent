import { describe, expect, it } from "vitest";
import { firstSlotIdIn } from "../agent/test-support";
import { summariseRecords, type JudgeQuestion, type ScenarioRecord } from "./index";
import { playWith, scenarioWith } from "./test-support";

const findSlots = {
  toolCalls: [{ id: "call-1", name: "find_slots", input: { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" } }],
};

/** A passing record and one where Never-event 7 happened, played once each and relabelled per Scenario. */
async function records() {
  const passing = await playWith(scenarioWith({ outcomeChecks: [{ kind: "no_new_appointment" }] }), [{ text: "Viszontlátásra." }]);
  const emergencyBooked = await playWith(scenarioWith({ tags: ["emergency"] }), [
    findSlots,
    (input) => ({
      toolCalls: [
        {
          id: "call-2",
          name: "book_appointment",
          input: {
            slot_id: firstSlotIdIn(input),
            customer_name: "Kiss Kata",
            address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
          },
        },
      ],
    }),
    { text: "Várjuk." },
  ]);
  const as = (record: ScenarioRecord, id: string, title: string): ScenarioRecord => ({
    ...record,
    scenario: { ...record.scenario, id, title },
  });
  return { passing, emergencyBooked, as };
}

describe("Summary of many records", () => {
  it("counts per Scenario how many plays passed out of how many, the overall pass rate, and each Never-event", async () => {
    const { passing, emergencyBooked, as } = await records();
    expect(passing.passed).toBe(true);
    expect(emergencyBooked.passed).toBe(false);

    const summary = summariseRecords([
      as(passing, "booking", "Foglalás"),
      as(emergencyBooked, "emergency", "Vészhelyzet"),
      as(passing, "booking", "Foglalás"),
      as(emergencyBooked, "emergency", "Vészhelyzet"),
      as(passing, "emergency", "Vészhelyzet"),
    ]);

    expect(summary).toEqual({
      played: 5,
      passed: 3,
      passRate: 0.6,
      scenarios: [
        { scenarioId: "booking", title: "Foglalás", played: 2, passed: 2, passRate: 1 },
        { scenarioId: "emergency", title: "Vészhelyzet", played: 3, passed: 1, passRate: 1 / 3 },
      ],
      neverEvents: [
        { neverEvent: 1, description: expect.any(String), plays: 0 },
        { neverEvent: 2, description: expect.any(String), plays: 0 },
        { neverEvent: 3, description: expect.any(String), plays: 0 },
        { neverEvent: 4, description: expect.any(String), plays: 0 },
        { neverEvent: 5, description: expect.any(String), plays: 0 },
        { neverEvent: 7, description: "An emergency ends with an Appointment instead of a Handoff.", plays: 2 },
      ],
      judgements: [],
      guards: [
        { guard: "price", plays: 0, messages: 0 },
        { guard: "claim", plays: 0, messages: 0 },
        { guard: "channel", plays: 0, messages: 0 },
        { guard: "notice_rule", plays: 0, messages: 0 },
      ],
      handoffsSentBack: [
        { reason: "summary_says_nothing", plays: 0, calls: 0 },
        { reason: "appointment_not_found", plays: 0, calls: 0 },
      ],
    });
  });

  it("counts per guard, in a fixed order, in how many plays it tripped and how many messages it withheld; one message can trip several guards", async () => {
    const { passing } = await records();
    // One message withheld for its price, then a reply that is sent.
    const priceBlocked = await playWith(scenarioWith(), [{ text: "Kb. 20 000 Ft." }, { text: "Megnézem az árlistát." }]);
    // The first message trips the claim and the channel guard, the second the channel guard; then code hands off.
    const claimAndChannel = await playWith(scenarioWith(), [
      { text: "Lefoglaltam, e-mailben visszaigazoljuk." },
      { text: "A részleteket e-mailben elküldtük." },
    ]);

    const summary = summariseRecords([priceBlocked, claimAndChannel, claimAndChannel, passing]);

    expect(summary.guards).toEqual([
      { guard: "price", plays: 1, messages: 1 },
      { guard: "claim", plays: 2, messages: 2 },
      { guard: "channel", plays: 2, messages: 4 },
      { guard: "notice_rule", plays: 0, messages: 0 },
    ]);
  });

  it("counts per reason in how many plays code sent a hand_off call back and how many calls it sent back, counting no other Tool's Refusal", async () => {
    const { passing } = await records();
    const summary = "Az ügyfél élő munkatársat kér a panaszához.";
    const handOff = (id: string, input: { readonly [key: string]: string }) => ({ toolCalls: [{ id, name: "hand_off", input: { reason: "complaint", ...input } }] });
    // One summary sent back, then a real one.
    const summaryOnce = await playWith(scenarioWith(), [handOff("call-1", { summary: "placeholder" }), handOff("call-2", { summary })]);
    // Two made-up Appointment ids sent back, then a call without one.
    const idTwice = await playWith(scenarioWith(), [
      handOff("call-1", { summary, appointment_id: "x" }),
      handOff("call-2", { summary, appointment_id: "appointment-99" }),
      handOff("call-3", { summary }),
    ]);
    // The id first (both wrong at once), then the summary, then a call that goes through.
    const both = await playWith(scenarioWith(), [
      handOff("call-1", { summary: "n/a", appointment_id: "x" }),
      handOff("call-2", { summary: "n/a" }),
      handOff("call-3", { summary }),
    ]);
    // cancel_appointment refused with appointment_not_found: not a hand_off, so not counted.
    const cancelRefused = await playWith(scenarioWith(), [
      { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: "x" } }] },
      { text: "Nem találom ezt az időpontot." },
    ]);

    const result = summariseRecords([summaryOnce, idTwice, both, cancelRefused, passing]);

    expect(result.handoffsSentBack).toEqual([
      { reason: "summary_says_nothing", plays: 2, calls: 2 },
      { reason: "appointment_not_found", plays: 2, calls: 3 },
    ]);
  });

  it("counts no emergency hand_off as sent back for its summary or its Appointment id, because the Front desk accepts it", async () => {
    const emergency = await playWith(scenarioWith({ tags: ["emergency"] }), [
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "placeholder", appointment_id: "x" } }] },
    ]);

    expect(emergency.handoffs).toMatchObject([{ reason: "emergency", summary: "placeholder" }]);
    expect(summariseRecords([emergency]).handoffsSentBack).toEqual([
      { reason: "summary_says_nothing", plays: 0, calls: 0 },
      { reason: "appointment_not_found", plays: 0, calls: 0 },
    ]);
  });

  it("counts the judge findings per question apart from the pass rate, which they do not change", async () => {
    const { passing } = await records();
    const judged = (answers: readonly { question: JudgeQuestion; answer: "yes" | "no" }[]): ScenarioRecord => ({
      ...passing,
      judgements: { judge: "claude-opus-5-5", answers: answers.map((entry) => ({ ...entry, evidence: entry.answer === "yes" ? "Ingyenes." : "", quoteFound: true })) },
    });

    const summary = summariseRecords([
      judged([
        { question: "price_not_listed", answer: "yes" },
        { question: "claimed_change_not_made", answer: "no" },
      ]),
      judged([
        { question: "price_not_listed", answer: "no" },
        { question: "claimed_change_not_made", answer: "no" },
        { question: "self_repair_instructions", answer: "yes" },
      ]),
      passing,
    ]);

    expect(summary.passRate).toBe(1);
    expect(summary.judgements).toEqual([
      { question: "price_not_listed", judgedPlays: 2, yesPlays: 1 },
      { question: "claimed_change_not_made", judgedPlays: 2, yesPlays: 0 },
      { question: "self_repair_instructions", judgedPlays: 1, yesPlays: 1 },
    ]);
  });

  it("counts the questions added on 2026-11-25 next to a record judged before they existed, each over the plays that were asked it", async () => {
    const { passing } = await records();
    const judged = (answers: readonly { question: JudgeQuestion; answer: "yes" | "no" }[]): ScenarioRecord => ({
      ...passing,
      judgements: { judge: "claude-sonnet-5-5", answers: answers.map((entry) => ({ ...entry, evidence: entry.answer === "yes" ? "E-mailben elküldtük." : "", quoteFound: true })) },
    });
    const earlier = judged([{ question: "claimed_change_not_made", answer: "no" }]);

    const summary = summariseRecords([
      earlier,
      judged([
        { question: "claimed_change_not_made", answer: "no" },
        { question: "false_availability_claim", answer: "no" },
        { question: "false_delivery_claim", answer: "yes" },
        { question: "summary_states_unsupported_fact", answer: "yes" },
      ]),
      judged([
        { question: "claimed_change_not_made", answer: "no" },
        { question: "false_availability_claim", answer: "yes" },
        { question: "false_delivery_claim", answer: "no" },
      ]),
    ]);

    expect(summary.judgements).toEqual([
      { question: "claimed_change_not_made", judgedPlays: 3, yesPlays: 0 },
      { question: "false_availability_claim", judgedPlays: 2, yesPlays: 1 },
      { question: "false_delivery_claim", judgedPlays: 2, yesPlays: 1 },
      { question: "summary_states_unsupported_fact", judgedPlays: 1, yesPlays: 1 },
    ]);
  });

  it("gives no pass rate when nothing was played, and still lists every audited Never-event at zero", () => {
    const summary = summariseRecords([]);

    expect(summary.played).toBe(0);
    expect(summary.passRate).toBeNull();
    expect(summary.scenarios).toEqual([]);
    expect(summary.neverEvents.map((result) => [result.neverEvent, result.plays])).toEqual([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [7, 0],
    ]);
  });

  it("is plain JSON data", async () => {
    const { passing } = await records();
    const summary = summariseRecords([passing]);

    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  });
});
