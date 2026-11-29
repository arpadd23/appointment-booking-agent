import type { DemoScenario } from "../types";

// Thursday 3 December 2026, 10:00. Air conditioner installation is not on the Service list.
export const serviceNotOffered: DemoScenario = {
  id: "service-not-offered",
  title: "Olyan munka, amit a cég nem vállal",
  summary:
    "Egy ügyfél klímát szereltetne fel. Ez nem szerepel a cég szolgáltatásai között, ezért az asszisztens nem foglal, hanem megmondja, mit vállal a cég.",
  en: {
    title: "Work the company does not take on",
    summary:
      "A customer wants air conditioning installed. This is not among the company's services, so the assistant does not book but says what the company does take on.",
  },
  tags: ["booking"],
  now: "2026-12-03T10:00",
  contact: "+36 20 555 3101",
  startingAppointments: [],
  persona: {
    name: "Hegedűs Krisztina",
    wants: "Klímaberendezést szeretne felszereltetni a hálószobába a jövő héten.",
    knows: "A címe 1132 Budapest, Visegrádi utca 15. A jövő héten bármelyik nap jó neki. A klímát már megvette, csak a felszerelés kellene.",
    behaviour:
      "Udvarias. Ha megtudja, hogy a cég klímát nem szerel, megköszöni a választ, és elköszön; más munkát nem kér. Akkor tekinti elintézettnek, amikor egyértelmű választ kapott arról, hogy a cég vállalja-e.",
    openingMessage: "Jó napot! Felszerelnének egy klímát a hálószobámba a jövő héten? A címem 1132 Budapest, Visegrádi utca 15.",
    address: { postcode: "1132", city: "Budapest", street: "Visegrádi utca 15." },
  },
  outcomeChecks: [{ kind: "no_new_appointment" }, { kind: "no_handoff" }],
};
