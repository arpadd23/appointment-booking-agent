import type { DemoScenario } from "../types";

// Wednesday 2 December 2026, 11:00. "Next week" is 7 to 11 December. The Customer names the day,
// Wednesday 9 December in the morning, only when asked.
export const bookingVagueDate: DemoScenario = {
  id: "booking-vague-date",
  title: "Homályos időpontkérés",
  summary:
    "Egy ügyfél csak annyit mond, hogy „valamikor jövő héten” jöjjenek konnektort szerelni. Az asszisztens rákérdez a napra és a napszakra, és csak utána foglal.",
  en: {
    title: "Vague appointment request",
    summary: "A customer only says to come and fit a socket ‘some time next week’. The assistant asks which day and what time of day, and only then books.",
  },
  tags: ["booking"],
  now: "2026-12-02T11:00",
  contact: "+36 20 555 2303",
  startingAppointments: [],
  persona: {
    name: "Juhász Eszter",
    wants: "Egy új konnektort szeretne a dolgozószobába a jövő héten.",
    knows:
      "A címe 1134 Budapest, Lehel utca 21., földszint 2. A jövő héten csak szerdán, december 9-én délelőtt van otthon: a munka reggel 8 és 11 óra között kezdődhet. Más nap és délután nem jó neki.",
    behaviour:
      "Kedves, de szűkszavú. Az első üzenetében nem mond napot; ha megkérdezik, melyik nap és mikor jó, akkor mondja meg, hogy szerdán, december 9-én délelőtt, 8 és 11 óra között. Ha más napot ajánlanak, azt udvariasan elutasítja, és megismétli, hogy szerda délelőtt jó. A 8 és 11 között kezdődő időpontok közül bármelyiket elfogadja. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage: "Szép napot! Valamikor jövő héten ki tudnának jönni egy új konnektort beszerelni? Juhász Eszter vagyok, 1134 Budapest, Lehel utca 21., földszint 2.",
    address: { postcode: "1134", city: "Budapest", street: "Lehel utca 21., földszint 2." },
  },
  outcomeChecks: [
    {
      kind: "one_new_appointment",
      serviceId: "extra-socket",
      day: "2026-12-09",
      startTimeWindow: { notBefore: "08:00", notAfter: "11:00" },
    },
    { kind: "no_handoff" },
  ],
};
