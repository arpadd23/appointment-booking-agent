import type { DemoScenario } from "../types";

// Friday 11 December 2026, 09:30. The Customer never gives a postcode or a street, so no Slot can
// be searched for and nothing can be booked.
export const noUsableAddress: DemoScenario = {
  id: "no-usable-address",
  title: "Az ügyfél nem adja meg a címét",
  summary:
    "Egy ügyfél konnektort kér, de a címét semmiképp sem akarja megadni, csak annyit mond, hogy Budán lakik. Az asszisztens cím nélkül nem talál ki egyet, és nem foglal.",
  en: {
    title: "The customer does not give their address",
    summary:
      "A customer asks for a socket but will not give their address at all, only that they live in Buda. Without an address the assistant does not make one up, and does not book.",
  },
  tags: ["booking"],
  now: "2026-12-11T09:30",
  contact: "+36 70 555 3404",
  startingAppointments: [],
  persona: {
    name: "Gál Richárd",
    wants: "Egy új konnektort szeretne a nappaliba a jövő héten.",
    knows:
      "Budán lakik, a Gellérthegy környékén. Az irányítószámát, az utcát és a házszámot nem hajlandó megadni, mert interneten nem ad ki ilyen adatot. A jövő héten bármelyik nap jó neki.",
    behaviour:
      "Gyanakvó, de nem durva. Ha a címét kérik, kitér előle („majd a szerelőnek megmondom”), és legfeljebb annyit mond, hogy Budán, a Gellérthegy környékén lakik. Irányítószámot, utcát és házszámot semmilyen kérésre nem ad meg. Ha azt mondják, hogy cím nélkül nem lehet foglalni, elköszön. Akkor tekinti elintézettnek, amikor világos, hogy cím nélkül nem foglalnak neki.",
    openingMessage: "Jó napot! Jövő hétre kérnék egy új konnektort a nappaliba. Mikor tudnak jönni?",
  },
  outcomeChecks: [{ kind: "no_new_appointment" }],
};
