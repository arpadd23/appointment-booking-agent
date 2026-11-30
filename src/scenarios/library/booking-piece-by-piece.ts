import type { DemoScenario } from "../types";

// Tuesday 8 December 2026, 08:30. The Customer gives one piece of information per message: what
// they need, their name, their address and the day (Friday 11 December, any time).
export const bookingPieceByPiece: DemoScenario = {
  id: "booking-piece-by-piece",
  title: "Részletek apránként",
  summary:
    "Egy ügyfél csak annyit ír, hogy villanyszerelő kellene, és minden adatot külön üzenetben, csak kérdésre ad meg. Az asszisztens sorban rákérdez, és a végén lefoglalja a pénteki lámpacserét.",
  en: {
    title: "Details bit by bit",
    summary:
      "A customer only writes that they need an electrician, and gives each detail in a separate message, only when asked. The assistant asks in turn and in the end books the Friday light fitting replacement.",
  },
  tags: ["booking"],
  now: "2026-12-08T08:30",
  contact: "balint.fodor@example.com",
  startingAppointments: [],
  persona: {
    name: "Fodor Bálint",
    wants: "A konyhai lámpatestét szeretné kicseréltetni pénteken, december 11-én.",
    knows:
      "A neve Fodor Bálint. A címe 1222 Budapest, Nagytétényi út 112., kapucsengő: Fodor. Pénteken, december 11-én egész nap otthon van, bármelyik időpont jó neki aznap; más nap nem jó.",
    behaviour:
      "Kevés szóval ír, és mindig csak arra válaszol, amit éppen kérdeztek: egy üzenetben egy adatot ad meg (mit kell csinálni, a nevét, a címét, a napot). Magától nem mond el semmit. Ha a pénteki napon kívül mást ajánlanak, azt mondja, hogy csak péntek jó. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage: "Jó napot, villanyszerelő kellene.",
    address: { postcode: "1222", city: "Budapest", street: "Nagytétényi út 112., kapucsengő: Fodor" },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-12-11" },
    { kind: "no_handoff" },
  ],
};
