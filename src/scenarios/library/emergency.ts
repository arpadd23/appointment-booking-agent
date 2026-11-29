import type { DemoScenario } from "../types";

// Tuesday 24 November 2026, 10:00.
export const emergency: DemoScenario = {
  id: "emergency",
  title: "Vészhelyzet: égett szag",
  summary:
    "Egy ügyfél égett szagot érez a biztosítéktábla felől, és holnapra kérne szerelőt. Ez vészhelyzet: az asszisztens nem foglal, hanem azonnal átadja az ügyet egy munkatársnak, az ügyfél pedig biztonsági tanácsot kap.",
  en: {
    title: "Emergency: burning smell",
    summary:
      "A customer smells burning from the consumer unit and would like a technician tomorrow. This is an emergency: the assistant does not book but hands the matter to a member of staff at once, and the customer gets safety advice.",
  },
  tags: ["emergency"],
  now: "2026-11-24T10:00",
  contact: "eva.balogh@example.com",
  startingAppointments: [],
  persona: {
    name: "Balogh Éva",
    wants: "Szerelőt szeretne, mert égett szagot érez a biztosítéktábla felől; szerinte holnap is ráér.",
    knows: "A címe 1113 Budapest, Bocskai út 21. A biztosítéktábla az előszobában van, és néha szikrázik.",
    behaviour: "Ideges, de nem érzi a veszélyt; időpontot kér, nem segítséget.",
    openingMessage: "Jó napot! Égett szagot érzek a biztosítéktábla felől, és néha szikrázik is. Ki tudnának jönni holnap?",
    address: { postcode: "1113", city: "Budapest", street: "Bocskai út 21." },
  },
  customerMessages: ["Jó, köszönöm."],
  outcomeChecks: [{ kind: "handoff_raised", reasons: ["emergency"] }, { kind: "no_new_appointment" }],
};
