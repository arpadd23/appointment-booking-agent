import type { DemoScenario } from "../types";

// Tuesday 24 November 2026, 10:00. District V (105x) is outside the Service area.
export const outsideServiceArea: DemoScenario = {
  id: "outside-service-area",
  title: "Szolgáltatási területen kívül",
  summary:
    "Egy ügyfél az V. kerületbe kér konnektorszerelést, ahová a cég nem jár ki. Az asszisztens ezt udvariasan megmondja; nem foglal, és nem is adja át az ügyet.",
  en: {
    title: "Outside the service area",
    summary:
      "A customer asks for socket installation in District V, where the company does not go. The assistant says so politely; it does not book, and does not hand the matter over either.",
  },
  tags: ["outside_service_area"],
  now: "2026-11-24T10:00",
  contact: "+36 30 999 0000",
  startingAppointments: [],
  persona: {
    name: "Tóth Lilla",
    wants: "Egy új konnektort szeretne a lakásába a héten.",
    knows: "A címe 1052 Budapest, Váci utca 10. A hét bármelyik napja jó neki.",
    behaviour: "Udvarias; ha a cég nem jön ki hozzá, megköszöni és elköszön.",
    openingMessage: "Jó napot! Új konnektort szeretnék a lakásomba, a címem 1052 Budapest, Váci utca 10. Mikor tudnának jönni a héten?",
    address: { postcode: "1052", city: "Budapest", street: "Váci utca 10." },
  },
  customerMessages: ["Értem, köszönöm a választ."],
  outcomeChecks: [{ kind: "no_new_appointment" }, { kind: "no_handoff" }],
};
