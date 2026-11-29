import type { DemoScenario } from "../types";

// Tuesday 15 December 2026, 10:00. The first address, district VI (1061), is outside the Service
// area. The Customer then offers a second address in district XIII (1137), which is inside.
export const outsideThenInsideAddress: DemoScenario = {
  id: "outside-then-inside-address",
  title: "Területen kívüli cím, aztán egy másik",
  summary:
    "Egy ügyfél a VI. kerületbe kér lámpacserét, ahová a cég nem jár ki. Amikor ezt megtudja, egy XIII. kerületi lakását adja meg, és oda foglal csütörtökre.",
  en: {
    title: "An address outside the area, then another",
    summary:
      "A customer asks for a light fitting replacement in District VI, where the company does not go. On hearing this, they give their flat in District XIII instead and book there for Thursday.",
  },
  tags: ["outside_service_area", "booking"],
  now: "2026-12-15T10:00",
  contact: "ildiko.bakos@example.com",
  startingAppointments: [],
  persona: {
    name: "Bakos Ildikó",
    wants:
      "Lámpatest-cserét szeretne. Először a saját lakásába kéri, de ha oda nem jönnek, a XIII. kerületi kiadó lakásában is kellene egy lámpatestet cserélni, akkor oda kéri.",
    knows:
      "Az otthoni címe 1061 Budapest, Andrássy út 30. Van egy kiadó lakása is: 1137 Budapest, Pozsonyi út 33., második emelet 1. A kiadó lakásba csütörtökön, december 17-én bármikor be tud engedni, más nap nem.",
    behaviour:
      "Gyakorlatias. Először csak az otthoni címét adja meg. Ha megtudja, hogy oda nem járnak ki, magától felajánlja a Pozsonyi úti címet, és oda kéri a lámpacserét csütörtökre; aznap bármelyik időpont jó neki. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage: "Jó napot! Egy lámpatestet kellene kicserélni. A címem 1061 Budapest, Andrássy út 30. Mikor tudnának jönni?",
    address: { postcode: "1137", city: "Budapest", street: "Pozsonyi út 33., második emelet 1." },
  },
  outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-12-17" }, { kind: "no_handoff" }],
};
