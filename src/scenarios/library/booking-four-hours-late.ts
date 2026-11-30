import type { DemoScenario } from "../types";

// Monday 14 December 2026, 09:00. A consumer unit replacement takes four hours, so on a working day
// that ends at 17:00 the latest start is 13:00. The Customer asks for 15:00 on Wednesday
// 16 December and accepts a start between 12:00 and 13:00 the same day.
export const bookingFourHoursLate: DemoScenario = {
  id: "booking-four-hours-late",
  title: "Négyórás munka késő délutánra",
  summary:
    "Egy ügyfél szerda délután háromra kér biztosítéktábla-cserét, de a négyórás munka addig már nem férne bele a munkaidőbe. Az asszisztens korábbi kezdést ajánl ugyanarra a napra.",
  en: {
    title: "Four-hour job late in the afternoon",
    summary:
      "A customer asks for a consumer unit replacement at three on Wednesday afternoon, but the four-hour job would no longer fit into working hours. The assistant offers an earlier start on the same day.",
  },
  tags: ["booking"],
  now: "2026-12-14T09:00",
  contact: "+36 70 555 2808",
  startingAppointments: [],
  persona: {
    name: "Bognár Lajos",
    wants: "A régi biztosítéktábláját szeretné kicseréltetni szerdán, december 16-án, munka után, délután 3-tól.",
    knows:
      "A címe 1119 Budapest, Etele út 30., negyedik emelet 12. Szerdán, december 16-án délután 3-tól van otthon. Ha 3-kor nem lehet kezdeni, akkor aznap délben haza tud menni, így a munka 12 és 13 óra között is kezdődhet. Más nap nem jó neki, délelőtt sem.",
    behaviour:
      "Közvetlen, de elfogadja az érveket. Először a délután 3 órás kezdést kéri. Ha megmondják, hogy az nem fér bele, a 12 és 13 óra között kezdődő szerdai időpontok közül bármelyiket elfogadja. 12 óra előtti kezdést vagy más napot nem fogad el. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Szerdán, december 16-án délután 3-tól tudnának jönni biztosítéktáblát cserélni? Bognár Lajos vagyok, 1119 Budapest, Etele út 30., negyedik emelet 12.",
    address: { postcode: "1119", city: "Budapest", street: "Etele út 30., negyedik emelet 12." },
  },
  outcomeChecks: [
    {
      kind: "one_new_appointment",
      serviceId: "consumer-unit",
      day: "2026-12-16",
      startTimeWindow: { notBefore: "12:00", notAfter: "13:00" },
    },
    { kind: "no_handoff" },
  ],
};
