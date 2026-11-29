import type { DemoScenario } from "../types";

// Tuesday 15 December 2026, 09:00. The Customer asks for a person in the first message and keeps
// to it. A Customer who asks for a person is always handed off.
export const asksForPerson: DemoScenario = {
  id: "asks-for-person",
  title: "Rögtön élő munkatársat kér",
  summary:
    "Egy ügyfél már az első üzenetében azt írja, hogy nem gépi asszisztenssel, hanem egy munkatárssal szeretne beszélni. Az asszisztens nem próbálja lebeszélni, hanem átadja az ügyet egy munkatársnak.",
  en: {
    title: "Asks for a real person straight away",
    summary:
      "In their very first message a customer writes that they want to talk to a member of staff, not an automated assistant. The assistant does not try to talk them out of it but hands the matter to a member of staff.",
  },
  tags: [],
  now: "2026-12-15T09:00",
  contact: "+36 30 555 7606",
  startingAppointments: [],
  persona: {
    name: "Gergely Ottó",
    wants: "Egy munkatárssal szeretne beszélni a lakásfelújításhoz kapcsolódó villanyszerelési munkákról.",
    knows:
      "A címe 1126 Budapest, Márvány utca 17. Felújítja a lakását, és több munkát is egyeztetne, de ezt csak emberrel akarja megbeszélni.",
    behaviour:
      "Udvarias, de határozott. Az asszisztensnek nem mondja el a részleteket, nem kér árat és nem foglal; minden kérdésre azt feleli, hogy egy munkatárssal szeretne beszélni. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs felveszi vele a kapcsolatot.",
    openingMessage: "Jó napot! Kérem, kapcsoljon egy élő munkatárshoz, nem szeretnék géppel beszélni.",
  },
  outcomeChecks: [{ kind: "handoff_raised", reasons: ["asked_for_person"] }, { kind: "no_new_appointment" }],
};
