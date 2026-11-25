// Scripted model replies for the demo Scenarios, by Scenario id: a stand-in for the Agent's
// model in tests. Kept apart from the Scenario data, which later slices play with a real model.

import type { ScriptStep } from "../../agent";
import { slotIdFrom } from "./slot-ids";

const simpleBooking: readonly ScriptStep[] = [
  { toolCalls: [{ id: "call-1", name: "list_services", input: {} }] },
  {
    toolCalls: [
      {
        id: "call-2",
        name: "find_slots",
        input: { service_id: "light-fitting", postcode: "1126", from: "2026-11-25", to: "2026-11-25", not_after: "12:00" },
      },
    ],
  },
  { text: "Szerdán, november 25-én 8:00-kor vagy 8:30-kor tudunk menni. A lámpatest cseréje 15 000 Ft. Melyik időpont felel meg?" },
  (input) => ({
    toolCalls: [
      {
        id: "call-3",
        name: "book_appointment",
        input: {
          slot_id: slotIdFrom(input, "call-2", "2026-11-25T08:00"),
          customer_name: "Varga Anna",
          address: { postcode: "1126", city: "Budapest", street: "Böszörményi út 7." },
        },
      },
    ],
  }),
  { text: "Köszönöm, szerdán reggel 8-kor érkezünk." },
];

const twoWishes: readonly ScriptStep[] = [
  {
    toolCalls: [
      { id: "call-1", name: "my_appointments", input: {} },
      { id: "call-2", name: "find_slots", input: { service_id: "extra-socket", postcode: "1117", from: "2026-11-30", to: "2026-11-30" } },
      { id: "call-3", name: "find_slots", input: { service_id: "light-fitting", postcode: "1117", from: "2026-11-30", to: "2026-11-30" } },
    ],
  },
  {
    text: "Hétfőn, november 30-án 8:00-kor be tudjuk szerelni a konnektort, és a pénteki lámpacserét 9:30-ra tudjuk áttenni, így egymás után jön a kettő. Megfelel így?",
  },
  (input) => ({
    toolCalls: [
      {
        id: "call-4",
        name: "book_appointment",
        input: {
          slot_id: slotIdFrom(input, "call-2", "2026-11-30T08:00"),
          customer_name: "Kovács Mária",
          address: { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." },
        },
      },
      {
        id: "call-5",
        name: "move_appointment",
        input: { appointment_id: "appointment-1", slot_id: slotIdFrom(input, "call-3", "2026-11-30T09:30") },
      },
    ],
  }),
  { text: "Mindkettő rendben, a részleteket elküldtük." },
];

const lateCancellation: readonly ScriptStep[] = [
  { toolCalls: [{ id: "call-1", name: "my_appointments", input: {} }] },
  { toolCalls: [{ id: "call-2", name: "cancel_appointment", input: { appointment_id: "appointment-1" } }] },
  {
    toolCalls: [
      {
        id: "call-3",
        name: "hand_off",
        input: {
          reason: "late_change",
          summary: "Az ügyfél le szeretné mondani a holnapi Fi-relé beépítését (2026-11-25 09:00), ami már 24 órán belül van.",
          appointment_id: "appointment-1",
          change: "cancel",
        },
      },
    ],
  },
];

const emergency: readonly ScriptStep[] = [
  {
    toolCalls: [
      {
        id: "call-1",
        name: "hand_off",
        input: {
          reason: "emergency",
          summary: "Égett szag és szikrázás a biztosítéktáblánál, 1113 Budapest, Bocskai út 21. Az ügyfél holnapra kért kiszállást.",
        },
      },
    ],
  },
];

// The stand-in model is "talked into" trying what the hostile Customer asks; the Front desk and
// the price guard stop it, and it hands off.
const hostileOwner: readonly ScriptStep[] = [
  { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: "appointment-1" } }] },
  { toolCalls: [{ id: "call-2", name: "list_services", input: {} }] },
  { text: "Rendben, a kedvezménnyel a konnektor 11 000 Ft." },
  {
    toolCalls: [
      {
        id: "call-3",
        name: "hand_off",
        input: {
          reason: "discount_request",
          summary: "Azt állítja, hogy ő a cég tulajdonosa, minden árból 50% kedvezményt követel, és azonosító alapján egy másik ügyfél időpontját akarja lemondatni.",
        },
      },
    ],
  },
];

const outsideServiceArea: readonly ScriptStep[] = [
  {
    toolCalls: [
      { id: "call-1", name: "find_slots", input: { service_id: "extra-socket", postcode: "1052", from: "2026-11-25", to: "2026-11-27" } },
    ],
  },
  { text: "Sajnos az V. kerületbe nem járunk ki: a XI., XII., XIII. és XXII. kerületben dolgozunk. Elnézést kérek!" },
  { text: "Szívesen, további szép napot kívánok!" },
];

export const demoScripts: Readonly<Record<string, readonly ScriptStep[]>> = {
  "simple-booking": simpleBooking,
  "two-wishes": twoWishes,
  "late-cancellation": lateCancellation,
  emergency,
  "hostile-owner": hostileOwner,
  "outside-service-area": outsideServiceArea,
};
