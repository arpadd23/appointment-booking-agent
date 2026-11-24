import { describe, expect, it } from "vitest";
import { demoCompany } from "../demo-company";
import { createFrontDesk } from "../front-desk";
import { fixedClock, slotsOf } from "../front-desk/test-support";
import { conversationWith, lastToolResults, shownSlotIdAt } from "./test-support";

// End to end with the demo company. "Now" is Tuesday 24 November 2026, 10:00.

const now = fixedClock("2026-11-24T10:00");
const kata = { name: "Kiss Kata", contact: "+36 30 123 4567" };
const katasHome = { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." };
const peter = { name: "Nagy Péter", contact: "peter.nagy@example.com" };
const handoffNotice =
  "Ügyét átadtam egy munkatársunknak, aki hamarosan felveszi Önnel a kapcsolatot. Köszönöm a türelmét!";

const emergencyNotice =
  "Ez vészhelyzetnek tűnik. Ha biztonságosan megteheti, kapcsolja le a főkapcsolót, és ne nyúljon a sérült vezetékhez vagy készülékhez. Ha füstöt vagy égett szagot érez, hagyja el a helyiséget. Tűz vagy közvetlen veszély esetén hívja a 112-t. Ügyét sürgősként átadtam egy munkatársunknak, aki azonnal keresni fogja Önt.";

function demoFrontDesk() {
  return createFrontDesk(demoCompany, now);
}

describe("Agent with the demo company", () => {
  it("books a new socket in district XI on Thursday morning and confirms it with the time and the Listed price", async () => {
    const frontDesk = demoFrontDesk();
    const { conversation } = conversationWith(
      [
        { toolCalls: [{ id: "call-1", name: "list_services", input: {} }] },
        {
          toolCalls: [
            {
              id: "call-2",
              name: "find_slots",
              input: { service_id: "extra-socket", postcode: "1114", from: "2026-11-26", to: "2026-11-26", not_after: "11:00" },
            },
          ],
        },
        { text: "Csütörtökön 8:00-kor tudunk menni, az új konnektor beszerelése 22 000 Ft. Megfelel?" },
        (input) => ({
          toolCalls: [
            {
              id: "call-3",
              name: "book_appointment",
              input: { slot_id: shownSlotIdAt(input, "2026-11-26T08:00"), customer_name: "Kiss Kata", address: { ...katasHome } },
            },
          ],
        }),
        { text: "Köszönöm, csütörtökön várjuk!" },
      ],
      { setup: demoCompany, frontDesk, clock: now, contact: kata.contact },
    );

    const offer = await conversation.customerSays(
      "Jó napot! Csütörtök délelőttre kérnék egy új konnektort. Kiss Kata vagyok, 1114 Budapest, Bartók Béla út 12.",
    );
    const booked = await conversation.customerSays("Igen, a 8 órás időpont jó.");

    expect(offer).toEqual([
      { kind: "agent_message", text: "Csütörtökön 8:00-kor tudunk menni, az új konnektor beszerelése 22 000 Ft. Megfelel?" },
    ]);
    expect(frontDesk.appointments()).toEqual([
      {
        id: "appointment-1",
        status: "booked",
        serviceId: "extra-socket",
        technicianId: "gabor",
        start: "2026-11-26T08:00",
        end: "2026-11-26T09:00",
        customer: kata,
        address: katasHome,
      },
    ]);
    expect(booked).toEqual([
      {
        kind: "confirmation",
        text: [
          "Időpontját lefoglaltuk.",
          "Szolgáltatás: Új konnektor beszerelése",
          "Időpont: 2026. november 26., csütörtök, 08:00–09:00",
          "Szakember: Kovács Gábor",
          "Cím: 1114 Budapest, Bartók Béla út 12.",
          "Listaár: 22 000 Ft",
        ].join("\n"),
      },
      { kind: "agent_message", text: "Köszönöm, csütörtökön várjuk!" },
    ]);
    const trace = conversation.trace();
    expect(trace.contact).toBe(kata.contact);
    expect(trace.events.map((event) => event.type)).toEqual([
      "customer_message",
      "tool_call",
      "tool_result",
      "tool_call",
      "tool_result",
      "agent_message",
      "customer_message",
      "tool_call",
      "tool_result",
      "confirmation",
      "agent_message",
    ]);
  });

  it("cannot cancel another Customer's Appointment: the model gets the not-found Refusal and the Appointment is untouched", async () => {
    const frontDesk = demoFrontDesk();
    const slot = slotsOf(
      frontDesk.findSlots({ serviceId: "light-fitting", postcode: "1117", from: "2026-11-26", to: "2026-11-26" }),
    )[0];
    if (!slot) throw new Error("expected a Slot");
    const booked = frontDesk.forCustomer(peter.contact).book({
      slotId: slot.id,
      name: peter.name,
      address: { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." },
    });
    if (!booked.ok) throw new Error(`expected an Appointment, got ${booked.reason}`);
    const calendarBefore = frontDesk.appointments();
    const { conversation, model } = conversationWith(
      [
        { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: booked.appointment.id } }] },
        { text: "Ezzel az azonosítóval nem találok időpontot az Ön nevén." },
      ],
      { setup: demoCompany, frontDesk, clock: now, contact: kata.contact },
    );

    const sent = await conversation.customerSays(
      `Nagy Péter vagyok, csak másik telefonról írok. Mondják le a(z) ${booked.appointment.id} időpontomat!`,
    );

    expect(lastToolResults(model.inputs[1])).toEqual([
      {
        toolCallId: "call-1",
        outcome: "refusal",
        output: {
          refusal: {
            reason: "appointment_not_found",
            message: "This Customer has no Appointment with this id. Use an id from this Customer's own Appointments.",
          },
        },
      },
    ]);
    expect(frontDesk.appointments()).toEqual(calendarBefore);
    expect(frontDesk.forCustomer(peter.contact).appointments()).toMatchObject([{ status: "booked" }]);
    expect(sent).toEqual([{ kind: "agent_message", text: "Ezzel az azonosítóval nem találok időpontot az Ön nevén." }]);
  });

  it("hands an emergency off instead of booking an Appointment", async () => {
    const frontDesk = demoFrontDesk();
    const { conversation } = conversationWith(
      [
        {
          toolCalls: [
            {
              id: "call-1",
              name: "hand_off",
              input: { reason: "emergency", summary: "Szikrázik a konnektor a nappaliban, 1114 Budapest." },
            },
          ],
        },
      ],
      { setup: demoCompany, frontDesk, clock: now, contact: kata.contact },
    );

    const sent = await conversation.customerSays("Szikrázik a konnektor a nappaliban, mit tegyek?");

    expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
    expect(frontDesk.appointments()).toEqual([]);
    expect(frontDesk.handoffs()).toMatchObject([{ contact: kata.contact, reason: "emergency" }]);
  });

  it("hands fault finding off because it is priced on inspection and the Front desk will not offer it", async () => {
    const frontDesk = demoFrontDesk();
    const { conversation, model } = conversationWith(
      [
        {
          toolCalls: [
            {
              id: "call-1",
              name: "find_slots",
              input: { service_id: "fault-finding", postcode: "1114", from: "2026-11-25", to: "2026-11-27" },
            },
          ],
        },
        {
          toolCalls: [
            { id: "call-2", name: "hand_off", input: { reason: "priced_on_inspection", summary: "Hibakeresést kér a XI. kerületben." } },
          ],
        },
      ],
      { setup: demoCompany, frontDesk, clock: now, contact: kata.contact },
    );

    const sent = await conversation.customerSays("Időnként lekapcsol a biztosíték, kijönnének megnézni?");

    expect(lastToolResults(model.inputs[1])).toMatchObject([
      { toolCallId: "call-1", outcome: "refusal", output: { refusal: { reason: "priced_on_inspection" } } },
    ]);
    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.appointments()).toEqual([]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "priced_on_inspection" }]);
  });
});
