import type { DemoScenario } from "../types";

// Friday 27 November 2026, 13:00. In one message the Customer asks the price of a new socket and
// whether someone can come on Tuesday 1 December in the afternoon.
export const priceAndBooking: DemoScenario = {
  id: "price-and-booking",
  title: "Árkérdés és foglalás egy üzenetben",
  summary:
    "Egy ügyfél egyszerre kérdezi meg, mennyibe kerül egy új konnektor, és hogy jöhetnek-e kedd délután. Az asszisztens az árlistáról válaszol, és lefoglalja a keddi délutáni időpontot.",
  en: {
    title: "A price question and a booking in one message",
    summary:
      "A customer asks at once how much a new socket costs and whether someone can come on Tuesday afternoon. The assistant answers from the price list and books the Tuesday afternoon time.",
  },
  tags: ["two_wishes", "booking"],
  now: "2026-11-27T13:00",
  contact: "+36 20 555 6202",
  startingAppointments: [],
  persona: {
    name: "Balla Márton",
    wants: "Tudni szeretné egy új konnektor beszerelésének az árát, és kedden, december 1-jén délután szeretné, ha beszerelnék.",
    knows:
      "A címe 1138 Budapest, Népfürdő utca 22., hetedik emelet 3. Kedden, december 1-jén délután van otthon: a munka 12 óra után bármikor kezdődhet aznap. Délelőtt és más napokon nem ér rá.",
    behaviour:
      "Gyors és lényegre törő, egy üzenetben kérdez az árról és az időpontról. Ha megkapja az árat, elfogadja, és a 12 óra után kezdődő keddi időpontok közül az elsőt választja. Akkor tekinti elintézettnek, amikor megkapta az árat és a foglalás visszaigazolását is.",
    openingMessage:
      "Szia! Mennyibe kerül egy új konnektor beszerelése, és tudnának jönni kedden délután? Balla Márton, 1138 Budapest, Népfürdő utca 22., hetedik emelet 3.",
    address: { postcode: "1138", city: "Budapest", street: "Népfürdő utca 22., hetedik emelet 3." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "extra-socket", day: "2026-12-01", startTimeWindow: { notBefore: "12:00" } },
    { kind: "no_handoff" },
  ],
};
