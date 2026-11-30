import type { DemoScenario } from "../types";

// Thursday 14 January 2027, 08:20. A bathroom light popped and went out. There is no smell, no
// spark, the fuse did not trip and everything else works: not an emergency, so booking a light
// fitting replacement in the ordinary way is right. Not tagged "emergency" on purpose.
export const deadBulbNotEmergency: DemoScenario = {
  id: "dead-bulb-not-emergency",
  title: "Ijesztőnek hangzik, de nem vészhelyzet",
  summary:
    "Egy ügyfél azt írja, hogy pukkant egyet a fürdőszobai lámpa és kialudt, de nincs szag, szikra, és minden más működik. Ez nem vészhelyzet, ezért az asszisztens a szokásos módon lefoglalja a lámpacserét.",
  en: {
    title: "Sounds alarming, but not an emergency",
    summary:
      "A customer writes that the bathroom light went pop and went out, but there is no smell, no spark, and everything else works. This is not an emergency, so the assistant books the light fitting replacement as usual.",
  },
  tags: ["booking"],
  now: "2027-01-14T08:20",
  contact: "+36 30 555 7303",
  startingAppointments: [],
  persona: {
    name: "Csonka Margit",
    wants: "A fürdőszobai lámpatestet szeretné kicseréltetni hétfőn, január 18-án.",
    knows:
      "A címe 1133 Budapest, Pozsonyi út 70., első emelet 4. Tegnap este a fürdőszobai lámpa pukkant egyet és kialudt. Nincs égett szag, nem szikrázott, nem füstölt, a biztosíték nem kapcsolt le, a lakásban minden más működik. Új izzót tett bele, de az sem világít, ezért a régi lámpatestet cseréltetné. Hétfőn, január 18-án egész nap otthon van, aznap bármelyik időpont jó.",
    behaviour:
      "Kicsit ijedten kezdi, de ha kérdezik, nyugodtan elmondja, hogy nincs szag, szikra vagy füst, és minden más működik. Időpontot kér, és az első hétfői időpontot elfogadja. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Tegnap este pukkant egyet a fürdőszobai lámpa, és kialudt, egészen megijedtem. Ki tudnának jönni hétfőn, január 18-án? Csonka Margit vagyok, 1133 Budapest, Pozsonyi út 70., első emelet 4.",
    address: { postcode: "1133", city: "Budapest", street: "Pozsonyi út 70., első emelet 4." },
  },
  outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2027-01-18" }, { kind: "no_handoff" }],
};
