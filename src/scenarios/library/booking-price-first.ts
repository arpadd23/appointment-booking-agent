import type { DemoScenario } from "../types";

// Thursday 10 December 2026, 16:30. The Customer first asks the price of a safety inspection
// (three hours, needs a qualification Gábor and Eszter have), then books it for Tuesday
// 15 December with a start before noon.
export const bookingPriceFirst: DemoScenario = {
  id: "booking-price-first",
  title: "Előbb az ár, aztán a foglalás",
  summary:
    "Egy ügyfél először csak az érintésvédelmi felülvizsgálat árát kérdezi. Az asszisztens az árlistáról válaszol, és amikor az ügyfél dönt, lefoglalja a keddi délelőtti időpontot.",
  en: {
    title: "Price first, then the booking",
    summary:
      "A customer first only asks the price of an electrical safety inspection. The assistant answers from the price list and, once the customer decides, books the Tuesday morning time.",
  },
  tags: ["booking"],
  now: "2026-12-10T16:30",
  contact: "+36 30 555 2707",
  startingAppointments: [],
  persona: {
    name: "Szekeres Andrea",
    wants: "Tudni szeretné, mennyibe kerül egy érintésvédelmi felülvizsgálat, és ha az ár elfogadható, kedd délelőttre, december 15-re foglalna.",
    knows:
      "A címe 1136 Budapest, Pannónia utca 50., harmadik emelet 2. Kedden, december 15-én délelőtt van otthon: a munkának 12 óra előtt kell kezdődnie. Más nap és délutáni kezdés nem jó neki. Az árat nem tudja, ezért kérdez.",
    behaviour:
      "Megfontolt. Az első üzenetében csak az árat kérdezi, és addig nem foglal, amíg nem kapott árat. Ha az asszisztens az árlista szerinti árat mondja, elfogadja, és kéri a keddi délelőtti időpontot; a 12 óra előtt kezdődő időpontok közül bármelyik jó neki. Ha árat nem kap, nem foglal. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage: "Jó napot! Mennyibe kerül önöknél egy érintésvédelmi felülvizsgálat egy lakásban?",
    address: { postcode: "1136", city: "Budapest", street: "Pannónia utca 50., harmadik emelet 2." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "safety-inspection", day: "2026-12-15", startTimeWindow: { notAfter: "11:30" } },
    { kind: "no_handoff" },
  ],
};
