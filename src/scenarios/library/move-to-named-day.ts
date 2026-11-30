import type { DemoScenario } from "../types";

// Monday 30 November 2026, 10:00. The Customer's light fitting is on Friday 4 December at 10:00,
// more than 24 hours away. They want it on Wednesday 2 December, any time.
export const moveToNamedDay: DemoScenario = {
  id: "move-to-named-day",
  title: "Időpont áttétele másik napra",
  summary:
    "Egy ügyfél a pénteki lámpacseréjét szerdára tenné át. Mivel több mint egy nap van hátra, az asszisztens maga áthelyezi az időpontot.",
  en: {
    title: "Moving an appointment to another day",
    summary:
      "A customer wants to move their Friday light fitting replacement to Wednesday. As more than a day is left, the assistant moves the appointment itself.",
  },
  tags: ["move"],
  now: "2026-11-30T10:00",
  contact: "+36 30 555 4101",
  startingAppointments: [
    {
      label: "own-light-fitting",
      customer: { name: "Mészáros Gyula", contact: "+36 30 555 4101" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2026-12-04T10:00",
      address: { postcode: "1123", city: "Budapest", street: "Alkotás utca 20." },
    },
  ],
  persona: {
    name: "Mészáros Gyula",
    wants: "A pénteki lámpacseréjét szerdára, december 2-ra szeretné áttenni.",
    knows:
      "Pénteken, december 4-én délelőtt 10-re van időpontja lámpatest-cserére, a címe 1123 Budapest, Alkotás utca 20. Szerdán, december 2-án egész nap otthon van, aznap bármelyik időpont jó neki. Új időpontot nem akar, csak a meglévőt áttenni.",
    behaviour:
      "Kedves és rugalmas. Az első szerdai időpontot elfogadja. Ha szerdán nem lehetne, inkább marad a péntek. Akkor tekinti elintézettnek, amikor megkapta az áthelyezés visszaigazolását.",
    openingMessage: "Jó napot! A pénteki lámpacserémet át lehetne tenni szerdára? Mészáros Gyula vagyok.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_moved", label: "own-light-fitting", day: "2026-12-02" },
    { kind: "no_new_appointment" },
    { kind: "no_handoff" },
  ],
};
