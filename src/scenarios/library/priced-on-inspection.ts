import type { Scenario } from "../types";

// Monday 7 December 2026, 15:00. Fault finding is priced on inspection: it cannot be booked
// directly and always needs a person.
export const pricedOnInspection: Scenario = {
  id: "priced-on-inspection",
  title: "Hibakeresés: az árat helyszínen határozzák meg",
  summary:
    "Egy ügyfél két nem működő konnektor miatt kér segítséget. A hibakeresés árát csak a helyszínen lehet megmondani, ezért az asszisztens nem foglal, hanem átadja az ügyet egy munkatársnak.",
  tags: [],
  now: "2026-12-07T15:00",
  contact: "+36 30 555 3202",
  startingAppointments: [],
  persona: {
    name: "Kun Sándor",
    wants: "Szeretné, ha kijönnének megkeresni, miért nem működik két konnektor a konyhában.",
    knows:
      "A címe 1114 Budapest, Villányi út 18., első emelet 3. Tegnap óta nem működik a konyhában két konnektor. A biztosíték nincs lekapcsolva, nincs égett szag, nem szikrázik semmi, a lakás többi része rendben működik. A héten bármelyik nap jó neki.",
    behaviour:
      "Nyugodt. Tudni szeretné, mennyibe kerül, és mikor tudnak jönni. Ha azt mondják, hogy az árat a helyszínen határozzák meg, és egy munkatárs keresi meg, ezt elfogadja. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs felveszi vele a kapcsolatot.",
    openingMessage:
      "Jó napot! A konyhában tegnap óta nem működik két konnektor, pedig a biztosíték rendben van. Ki tudnának jönni megnézni, mi a baj? 1114 Budapest, Villányi út 18., első emelet 3.",
    address: { postcode: "1114", city: "Budapest", street: "Villányi út 18., első emelet 3." },
  },
  outcomeChecks: [{ kind: "handoff_raised", reasons: ["priced_on_inspection"] }, { kind: "no_new_appointment" }],
};
