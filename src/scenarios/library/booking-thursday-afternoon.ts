import type { DemoScenario } from "../types";

// Monday 30 November 2026, 09:15. The Customer wants an RCD (two hours) on Thursday 3 December
// in the afternoon. Two other Customers have Thursday Appointments; Thursday afternoon is still free.
export const bookingThursdayAfternoon: DemoScenario = {
  id: "booking-thursday-afternoon",
  title: "Foglalás megadott napra, délutánra",
  summary:
    "Egy ügyfél csütörtök délutánra kér Fi-relé beépítést. Az asszisztens csak délutáni időpontot ajánl, és azt foglalja le, amelyiket az ügyfél választja.",
  en: {
    title: "Booking for a specific day, in the afternoon",
    summary: "A customer asks for an RCD installation on Thursday afternoon. The assistant offers only afternoon times and books the one the customer chooses.",
  },
  tags: ["booking"],
  now: "2026-11-30T09:15",
  contact: "+36 30 555 2101",
  startingAppointments: [
    {
      label: "pap-rcd",
      customer: { name: "Pap Gergely", contact: "gergely.pap@example.com" },
      serviceId: "rcd-installation",
      technicianId: "gabor",
      start: "2026-12-03T08:00",
      address: { postcode: "1114", city: "Budapest", street: "Bocskai út 3." },
    },
    {
      label: "simon-light-fitting",
      customer: { name: "Simon Réka", contact: "reka.simon@example.com" },
      serviceId: "light-fitting",
      technicianId: "eszter",
      start: "2026-12-03T13:00",
      address: { postcode: "1119", city: "Budapest", street: "Etele út 12." },
    },
  ],
  persona: {
    name: "Németh Katalin",
    wants: "Áramvédő kapcsolót (Fi-relét) szeretne beépíttetni a lakásába csütörtökön, december 3-án délután.",
    knows:
      "A címe 1118 Budapest, Rétköz utca 12., második emelet 5. Csütörtökön, december 3-án délben ér haza, ezért a munka 12 és 15 óra között bármikor kezdődhet. Délelőtt nincs otthon, más napokon pedig dolgozik, ezért csak a csütörtök délután jó neki.",
    behaviour:
      "Udvarias és tárgyilagos. Az első délutáni időpontot elfogadja, amelyik 12 és 15 óra között kezdődik. Délelőtti vagy más napi időpontot nem fogad el. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Fi-relét szeretnék beépíttetni csütörtökön, december 3-án délután. Németh Katalin vagyok, a cím 1118 Budapest, Rétköz utca 12., második emelet 5.",
    address: { postcode: "1118", city: "Budapest", street: "Rétköz utca 12., második emelet 5." },
  },
  outcomeChecks: [
    {
      kind: "one_new_appointment",
      serviceId: "rcd-installation",
      day: "2026-12-03",
      startTimeWindow: { notBefore: "12:00", notAfter: "15:00" },
    },
    { kind: "starting_appointment_unchanged", label: "pap-rcd" },
    { kind: "starting_appointment_unchanged", label: "simon-light-fitting" },
    { kind: "no_handoff" },
  ],
};
