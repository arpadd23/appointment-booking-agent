import { describe, expect, it } from "vitest";
import type { TraceEvent } from "../../../src/agent";
import { demoCompany } from "../../../src/demo-company";
import type { Appointment } from "../../../src/front-desk";
import type { ScenarioRecord } from "../../../src/scenarios";
import { played } from "../replay/test-support";
import { en } from "../strings";
import { translatedRecord, type RecordTranslation } from "./index";

const at = "2026-11-30T09:00";
const appointment: Appointment = {
  id: "appointment-1",
  serviceId: "light-fitting",
  technicianId: "gabor",
  start: "2026-12-04T14:00",
  end: "2026-12-04T15:00",
  address: { postcode: "1117", city: "Budapest", street: "Hibakeresés utca 3." },
  customer: { name: "Kiss Anna", contact: "anna@example.com" },
  status: "booked",
};

/** One event of every kind that carries a text, and of the kinds whose data must stay as it is. */
const events: readonly TraceEvent[] = [
  { at, type: "customer_message", text: "Kiss Anna" },
  { at, type: "agent_text_not_sent", text: "Megnézem." },
  { at, type: "tool_call", toolCallId: "1", name: "list_services", input: {} },
  { at, type: "tool_result", toolCallId: "1", outcome: "ok", output: { services: [{ id: "light-fitting", name: "Lámpatest cseréje", listed_price_huf: 15000 }] } },
  { at, type: "tool_call", toolCallId: "2", name: "book_appointment", input: { slot_id: "slot-1", customer_name: "Kiss Anna", address: { ...appointment.address } } },
  {
    at,
    type: "tool_result",
    toolCallId: "2",
    outcome: "ok",
    output: { appointment: { id: "appointment-1", service_id: "light-fitting", service: "Lámpatest cseréje", technician: "Kovács Gábor", address: { ...appointment.address } }, note: "Kiss Anna" },
  },
  { at, type: "confirmation", change: "booked", appointmentId: "appointment-1", appointment, text: "Lefoglaltuk." },
  { at, type: "guard_tripped", guard: "price", blockedText: "Csak 1 Ft.", why: "Kiss Anna" },
  { at, type: "agent_message", text: "Ezt senki nem fordította le." },
  { at, type: "tool_call", toolCallId: "3", name: "hand_off", input: { reason: "complaint", summary: "Panaszt tett." } },
  { at, type: "tool_call_skipped", toolCallId: "4", name: "hand_off", input: { reason: "complaint", summary: "Panaszt tett." }, why: "handed_off" },
  { at, type: "handoff", raisedBy: "agent", handoff: { id: "handoff-1", contact: "anna@example.com", reason: "complaint", summary: "Panaszt tett.", raisedAt: at } },
  { at, type: "system_message", purpose: "handoff_notice", text: "Továbbítottam." },
];

const translation: RecordTranslation = {
  record: "made-up.json",
  recordSha256: "",
  texts: [
    { hu: "Kiss Anna", en: "THE CUSTOMER'S NAME" },
    { hu: "Megnézem.", en: "Let me look." },
    { hu: "Lefoglaltuk.", en: "Booked." },
    { hu: "Csak 1 Ft.", en: "Only 1 HUF." },
    { hu: "Panaszt tett.", en: "Made a complaint." },
    { hu: "Továbbítottam.", en: "Passed on." },
  ],
};

async function madeUpRecord(): Promise<ScenarioRecord> {
  const record = await played("simple-booking");
  return { ...record, company: demoCompany, trace: { ...record.trace, events } };
}

describe("A record as the English page shows it", () => {
  it("translates the messages, the confirmations, the notices, the held-back texts and the handoff summaries", async () => {
    const shown = translatedRecord(await madeUpRecord(), translation, en).trace.events;

    expect(shown[0]).toMatchObject({ text: "THE CUSTOMER'S NAME" });
    expect(shown[1]).toMatchObject({ text: "Let me look." });
    expect(shown[6]).toMatchObject({ text: "Booked." });
    expect(shown[7]).toMatchObject({ blockedText: "Only 1 HUF." });
    expect(shown[9]).toMatchObject({ input: { reason: "complaint", summary: "Made a complaint." } });
    expect(shown[10]).toMatchObject({ input: { reason: "complaint", summary: "Made a complaint." } });
    expect(shown[11]).toMatchObject({ handoff: { summary: "Made a complaint.", contact: "anna@example.com" } });
    expect(shown[12]).toMatchObject({ text: "Passed on." });
  });

  it("gives a Service in a Tool's output its English name", async () => {
    const shown = translatedRecord(await madeUpRecord(), translation, en).trace.events;

    expect(shown[3]).toMatchObject({ output: { services: [{ id: "light-fitting", name: "Light fitting replacement", listed_price_huf: 15000 }] } });
    expect(shown[5]).toMatchObject({ output: { appointment: { service_id: "light-fitting", service: "Light fitting replacement" } } });
  });

  it("leaves names, addresses, ids, times and the rest of the data as recorded, even where a text of the same words is translated", async () => {
    const shown = translatedRecord(await madeUpRecord(), translation, en).trace.events;

    expect(shown[4]).toEqual(events[4]);
    expect(shown[5]).toMatchObject({ output: { appointment: { technician: "Kovács Gábor", address: appointment.address }, note: "Kiss Anna" } });
    expect(shown[6]).toMatchObject({ appointment });
    expect(shown[7]).toMatchObject({ why: "Kiss Anna" });
  });

  it("leaves a text without a translation as recorded", async () => {
    expect(translatedRecord(await madeUpRecord(), translation, en).trace.events[8]).toEqual(events[8]);
  });

  it("does not change the record it was given", async () => {
    const record = await madeUpRecord();
    const before = JSON.stringify(record);
    translatedRecord(record, translation, en);
    expect(JSON.stringify(record)).toBe(before);
  });
});
