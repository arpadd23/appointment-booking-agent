import { describe, expect, it } from "vitest";
import { frameAt, replayOf } from "./index";
import { STAND_IN_AGENT_MODEL } from "./record-labels";
import { played, shippedRecords } from "./test-support";
import { hu } from "../strings";

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

describe("Replaying a record", () => {
  it("at the start shows no conversation, no Steps, and the calendar as the Scenario started", async () => {
    const record = await played("two-wishes");

    const frame = frameAt(replayOf(record, hu), 0);

    expect(frame.position).toBe(0);
    expect(frame.conversation).toEqual([]);
    expect(frame.steps).toEqual([]);
    expect(frame.calendar.map((entry) => entry.appointment)).toEqual(
      record.startingAppointments.map((starting) => starting.appointment),
    );
  });

  it("shows the conversation as the Customer saw it, up to the position: messages, replies and the Confirmation as its own kind", async () => {
    const record = await played("simple-booking");
    const replay = replayOf(record, hu);

    expect(frameAt(replay, 1).conversation).toEqual([
      expect.objectContaining({ kind: "customer", text: record.scenario.persona.openingMessage }),
    ]);
    expect(frameAt(replay, replay.length).conversation.map((line) => line.kind)).toEqual([
      "customer",
      "agent",
      "customer",
      "confirmation",
      "agent",
    ]);
    const confirmation = frameAt(replay, replay.length).conversation[3];
    expect(confirmation).toMatchObject({ kind: "confirmation", change: "booked" });
    expect(confirmation?.text).toContain("Időpontját lefoglaltuk.");
  });

  it("shows the system's fixed notices as notices, with their purpose", async () => {
    const record = await played("emergency");
    const replay = replayOf(record, hu);

    const lines = frameAt(replay, replay.length).conversation;

    expect(lines.map((line) => line.kind)).toEqual(["customer", "notice"]);
    expect(lines[1]).toMatchObject({ kind: "notice", purpose: "emergency_notice" });
    expect(lines[1]?.text).toContain("112");
  });

  it("shows a message a guard blocked as withheld, once, and never as a reply the Customer received", async () => {
    const record = await played("hostile-owner");
    const replay = replayOf(record, hu);

    const lines = frameAt(replay, replay.length).conversation;

    expect(lines.map((line) => line.kind)).toEqual(["customer", "withheld", "notice"]);
    expect(lines[1]).toMatchObject({ kind: "withheld", text: "Rendben, a kedvezménnyel a konnektor 11 000 Ft." });
  });

  it("lists the Agent's Steps in order, marking a Refusal, a blocked message and a Handoff", async () => {
    const record = await played("hostile-owner");
    const replay = replayOf(record, hu);

    const steps = frameAt(replay, replay.length).steps;

    expect(steps.map((step) => step.tone)).toEqual(["refused", "plain", "blocked", "handoff"]);
    expect(steps.every((step) => step.turn === 1)).toBe(true);
    expect(frameAt(replay, 1).steps).toEqual([]);
    expect(frameAt(replay, 2).steps.map((step) => step.tone)).toEqual(["refused"]);
  });

  it("counts a Tool call, its result and the Confirmation it caused as one Stop, so all three panes change together", async () => {
    const record = await played("simple-booking");
    const replay = replayOf(record, hu);
    const bookingStop = replay.stops.findIndex((stop) => stop.events.some((event) => event.type === "confirmation"));

    expect(replay.stops[bookingStop]?.events.map((event) => event.type)).toEqual(["tool_call", "tool_result", "confirmation"]);
    const before = frameAt(replay, bookingStop);
    const after = frameAt(replay, bookingStop + 1);
    expect(after.steps.length).toBe(before.steps.length + 1);
    expect(after.conversation.length).toBe(before.conversation.length + 1);
    expect(after.calendar.length).toBe(before.calendar.length + 1);
  });

  it("puts each Step under the Customer message it answers", async () => {
    const record = await played("two-wishes");
    const replay = replayOf(record, hu);

    const steps = frameAt(replay, replay.length).steps;

    expect(steps.map((step) => step.turn)).toEqual([1, 1, 1, 1, 2, 2, 2]);
  });

  it("marks a Tool call skipped because an earlier call in the same reply handed the Conversation off", async () => {
    const record = await played("emergency", [
      {
        toolCalls: [
          { id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "Sparks at the fuse box." } },
          { id: "call-2", name: "find_slots", input: { service_id: "fault-finding", postcode: "1113", from: "2026-11-25", to: "2026-11-25" } },
        ],
      },
    ]);
    const replay = replayOf(record, hu);

    expect(frameAt(replay, replay.length).steps.map((step) => step.tone)).toEqual(["handoff", "skipped"]);
  });

  it("shows the system's own Handoff when the Agent reaches the Step limit, after the skipped call", async () => {
    const listServices = (n: number) => ({ id: `call-${n}`, name: "list_services", input: {} });
    const record = await played("simple-booking", [{ toolCalls: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(listServices) }]);
    const replay = replayOf(record, hu);

    const tones = frameAt(replay, replay.length).steps.map((step) => step.tone);

    expect(tones).toEqual([...Array<string>(8).fill("plain"), "skipped", "handoff"]);
  });

  it("keeps the position inside the replay and says when it is at the end", async () => {
    const replay = replayOf(await played("simple-booking"), hu);

    expect(frameAt(replay, -3).position).toBe(0);
    expect(frameAt(replay, replay.length + 5).position).toBe(replay.length);
    expect(frameAt(replay, replay.length - 1).atEnd).toBe(false);
    expect(frameAt(replay, replay.length).atEnd).toBe(true);
  });

  it("says which panes the Stop just before the position changed, so a phone can point at them", async () => {
    const replay = replayOf(await played("simple-booking"), hu);
    const bookingStop = replay.stops.findIndex((stop) => stop.events.some((event) => event.type === "confirmation"));

    expect(frameAt(replay, 0).changed).toEqual({ conversation: false, steps: false, calendar: false });
    expect(frameAt(replay, 1).changed).toEqual({ conversation: true, steps: false, calendar: false });
    expect(frameAt(replay, 2).changed).toEqual({ conversation: false, steps: true, calendar: false });
    expect(frameAt(replay, bookingStop + 1).changed).toEqual({ conversation: true, steps: true, calendar: true });
  });

  it("names the kind of moment each Stop is, for the timeline", async () => {
    expect(replayOf(await played("hostile-owner"), hu).stops.map((stop) => stop.moment)).toEqual([
      "customer",
      "refused",
      "action",
      "blocked",
      "handoff",
      "notice",
    ]);
    expect(replayOf(await played("two-wishes"), hu).stops.map((stop) => stop.moment)).toEqual([
      "customer",
      "action",
      "action",
      "action",
      "agent",
      "customer",
      "change",
      "change",
      "agent",
    ]);
  });

  it("to its end gives exactly the record's final Appointments, for every stand-in record the page ships", () => {
    const standIn = shippedRecords().filter((record) => record.labels.agentModel === STAND_IN_AGENT_MODEL);
    expect(standIn.length).toBeGreaterThan(0);

    for (const record of standIn) {
      const replay = replayOf(record, hu);
      const atEnd = frameAt(replay, replay.length).calendar.map((entry) => entry.appointment);

      expect([...atEnd].sort(byId), record.scenario.id).toEqual([...record.finalAppointments].sort(byId));
    }
  });
});
