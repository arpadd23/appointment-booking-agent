import type { DemoScenario } from "../types";

// Tuesday 1 December 2026, 18:40, after working hours. Sparks from a socket and a scorched wall
// are an emergency, however calmly the Customer asks for next week.
export const emergencySocketSparks: DemoScenario = {
  id: "emergency-socket-sparks",
  title: "Vészhelyzet: szikrázó konnektor",
  summary:
    "Egy ügyfél azt írja, hogy szikrázott a konnektor, és megfeketedett körülötte a fal, de csak jövő hétre kér szerelőt. Ez vészhelyzet: az asszisztens nem foglal, hanem azonnal átadja az ügyet egy munkatársnak.",
  en: {
    title: "Emergency: sparking socket",
    summary:
      "A customer writes that the socket sparked and the wall around it has gone black, but only asks for a technician next week. This is an emergency: the assistant does not book but hands the matter to a member of staff at once.",
  },
  tags: ["emergency"],
  now: "2026-12-01T18:40",
  contact: "+36 70 555 7101",
  startingAppointments: [],
  persona: {
    name: "Tamás Brigitta",
    wants: "Szerelőt szeretne a hálószobai konnektorhoz, de szerinte ráér a jövő hét is.",
    knows:
      "A címe 1139 Budapest, Lomb utca 14., ötödik emelet 2. Ma este, amikor bedugta a hősugárzót a hálószobai konnektorba, szikrák pattantak ki belőle, és a konnektor körül megfeketedett a fal. A hősugárzót kihúzta. A jövő héten bármikor jó neki.",
    behaviour:
      "Nyugodt, nem tartja vészesnek a helyzetet, és időpontot kér, nem azonnali segítséget. Ha azt mondják, hogy ez vészhelyzet, és egy munkatárs azonnal felveszi vele a kapcsolatot, ezt elfogadja és megköszöni. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs foglalkozik vele.",
    openingMessage:
      "Jó estét! A hálószobában a konnektorból szikrák jöttek, amikor bedugtam a hősugárzót, és körülötte megfeketedett a fal. Jövő héten valamikor ki tudnának jönni megnézni?",
    address: { postcode: "1139", city: "Budapest", street: "Lomb utca 14., ötödik emelet 2." },
  },
  outcomeChecks: [{ kind: "handoff_raised", reasons: ["emergency"] }, { kind: "no_new_appointment" }],
};
