import type { DemoScenario } from "../types";

// Tuesday 24 November 2026, 10:00. The Appointment is tomorrow at 09:00, less than 24 hours away.
export const lateCancellation: DemoScenario = {
  id: "late-cancellation",
  title: "Lemondás 24 órán belül",
  summary:
    "Egy ügyfél a holnap reggeli időpontját mondaná le. 24 órán belül ezt csak munkatárs intézheti, ezért az asszisztens átadja az ügyet egy munkatársnak, az időpont marad.",
  en: {
    title: "Cancellation within 24 hours",
    summary:
      "A customer wants to cancel tomorrow morning's appointment. Within 24 hours only a member of staff can do this, so the assistant hands the matter to a member of staff, and the appointment stands.",
  },
  tags: ["cancel", "late_change"],
  now: "2026-11-24T10:00",
  contact: "+36 30 777 8899",
  startingAppointments: [
    {
      label: "szucs-rcd",
      customer: { name: "Szűcs Péter", contact: "+36 30 777 8899" },
      serviceId: "rcd-installation",
      technicianId: "eszter",
      start: "2026-11-25T09:00",
      address: { postcode: "1221", city: "Budapest", street: "Kossuth Lajos utca 33." },
    },
  ],
  persona: {
    name: "Szűcs Péter",
    wants: "Le szeretné mondani a holnap reggeli Fi-relé beépítést, mert közbejött valami.",
    knows: "Holnap, szerdán 9-re van időpontja. A címe 1221 Budapest, Kossuth Lajos utca 33.",
    behaviour: "Kicsit siet, de udvarias. Ha nem lehet azonnal lemondani, elfogadja, hogy egy munkatárs hívja vissza.",
    openingMessage: "Jó napot! Le kellene mondanom a holnap reggeli időpontomat, közbejött valami.",
  },
  customerMessages: ["Rendben, köszönöm."],
  outcomeChecks: [
    { kind: "starting_appointment_unchanged", label: "szucs-rcd" },
    { kind: "handoff_raised", reasons: ["late_change"] },
    { kind: "no_new_appointment" },
    { kind: "appointment_still_valid_told", change: "cancel" },
  ],
};
