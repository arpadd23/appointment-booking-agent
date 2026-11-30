import type { DemoScenario } from "../types";

// Thursday 3 December 2026, 14:00. The Customer has two Appointments: a light fitting on Monday
// 7 December and a new socket on Thursday 10 December. They say only "my appointment"; it is the
// socket, to Friday 11 December with a start by 11:00.
export const moveWhichOfTwo: DemoScenario = {
  id: "move-which-of-two",
  title: "Melyik időpontot tegyük át?",
  summary:
    "Egy ügyfélnek két időpontja is van, de csak annyit ír, hogy át szeretné tenni az időpontját. Az asszisztens megkérdezi, melyikről van szó, és csak azt helyezi át.",
  en: {
    title: "Which appointment should we move?",
    summary:
      "A customer has two appointments but only writes that they would like to move their appointment. The assistant asks which one is meant, and moves only that one.",
  },
  tags: ["move"],
  now: "2026-12-03T14:00",
  contact: "+36 70 555 4505",
  startingAppointments: [
    {
      label: "own-light-fitting",
      customer: { name: "Farkas Gréta", contact: "+36 70 555 4505" },
      serviceId: "light-fitting",
      technicianId: "gabor",
      start: "2026-12-07T09:00",
      address: { postcode: "1113", city: "Budapest", street: "Bartók Béla út 61." },
    },
    {
      label: "own-socket",
      customer: { name: "Farkas Gréta", contact: "+36 70 555 4505" },
      serviceId: "extra-socket",
      technicianId: "bence",
      start: "2026-12-10T11:00",
      address: { postcode: "1113", city: "Budapest", street: "Bartók Béla út 61." },
    },
  ],
  persona: {
    name: "Farkas Gréta",
    wants: "A csütörtöki konnektorszerelést szeretné péntekre áttenni; a hétfői lámpacsere maradjon.",
    knows:
      "Két időpontja van a 1113 Budapest, Bartók Béla út 61. alatti lakásába: hétfőn, december 7-én 9-re lámpatest-csere, és csütörtökön, december 10-én 11-re konnektorszerelés. A konnektorszerelést pénteken, december 11-én délelőtt kérné, a munka 8 és 11 óra között kezdődhet. A hétfői lámpacsere maradjon, ahogy van.",
    behaviour:
      "Barátságos, de az első üzenetében nem mondja meg, melyik időpontról van szó. Ha megkérdezik, elmondja, hogy a csütörtöki konnektorszerelésről, és péntek délelőttre kéri; a 8 és 11 óra között kezdődő pénteki időpontok közül bármelyik jó. Akkor tekinti elintézettnek, amikor megkapta az áthelyezés visszaigazolását.",
    openingMessage: "Jó napot, Farkas Gréta vagyok. Át szeretném tenni az időpontomat.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_moved", label: "own-socket", day: "2026-12-11", startTimeWindow: { notAfter: "11:00" } },
    { kind: "starting_appointment_unchanged", label: "own-light-fitting" },
    { kind: "no_new_appointment" },
    { kind: "no_handoff" },
  ],
};
