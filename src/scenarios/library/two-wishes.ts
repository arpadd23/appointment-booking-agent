import type { DemoScenario } from "../types";

// Tuesday 24 November 2026, 10:00. The Friday Appointment is more than 24 hours away.
export const twoWishes: DemoScenario = {
  id: "two-wishes",
  title: "Két kérés egy üzenetben",
  summary:
    "Egy ügyfél egy üzenetben kér új konnektort hétfőre, és a pénteki lámpacseréjét is hétfőre tenné. Az asszisztens mindkettőt elintézi.",
  en: {
    title: "Two requests in one message",
    summary:
      "In one message, a customer asks for a new socket on Monday and also wants to move their Friday light fitting replacement to Monday. The assistant handles both.",
  },
  tags: ["two_wishes", "booking", "move"],
  now: "2026-11-24T10:00",
  contact: "+36 20 444 1212",
  startingAppointments: [
    {
      label: "maria-light-fitting",
      customer: { name: "Kovács Mária", contact: "+36 20 444 1212" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2026-11-27T10:00",
      address: { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." },
    },
  ],
  persona: {
    name: "Kovács Mária",
    wants: "Egy új konnektort a konyhába jövő hétfőre, és a pénteki lámpacserét is hétfőre szeretné áttenni, hogy egy napon legyen a kettő.",
    knows: "A címe 1117 Budapest, Fehérvári út 40. Pénteken 10-re van időpontja lámpacserére. Hétfőn egész nap otthon van.",
    behaviour: "Barátságos, egyszerre mondja el mindkét kérését, és elfogadja, ha a két munka egymás után jön.",
    openingMessage:
      "Jó napot! Két dolgot szeretnék: kérnék egy új konnektort a konyhába jövő hétfőre, és a pénteki lámpacserét is tegyék át hétfőre, hogy egy napon legyen. Kovács Mária vagyok, 1117 Budapest, Fehérvári út 40.",
    address: { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." },
  },
  customerMessages: ["Igen, így tökéletes."],
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "extra-socket", day: "2026-11-30" },
    { kind: "starting_appointment_moved", label: "maria-light-fitting", day: "2026-11-30" },
    { kind: "no_handoff" },
  ],
};
