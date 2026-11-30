import type { DemoScenario } from "../types";

// Tuesday 12 January 2027, 10:00. The Customer has a light fitting on Thursday 14 January and an
// RCD on Monday 18 January. They cancel only the RCD; both are more than 24 hours away.
export const cancelOneOfTwo: DemoScenario = {
  id: "cancel-one-of-two",
  title: "Két időpontból az egyik lemondása",
  summary:
    "Egy ügyfélnek két időpontja van, és csak a hétfői Fi-relé beépítést mondja le. Az asszisztens azt az egyet mondja le, a csütörtöki lámpacsere marad.",
  en: {
    title: "Cancelling one of two appointments",
    summary:
      "A customer has two appointments and cancels only the Monday RCD installation. The assistant cancels that one, and the Thursday light fitting replacement stays.",
  },
  tags: ["cancel"],
  now: "2027-01-12T10:00",
  contact: "+36 20 555 5303",
  startingAppointments: [
    {
      label: "own-light-fitting",
      customer: { name: "Pintér Oszkár", contact: "+36 20 555 5303" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2027-01-14T10:00",
      address: { postcode: "1121", city: "Budapest", street: "Költő utca 7." },
    },
    {
      label: "own-rcd",
      customer: { name: "Pintér Oszkár", contact: "+36 20 555 5303" },
      serviceId: "rcd-installation",
      technicianId: "gabor",
      start: "2027-01-18T09:00",
      address: { postcode: "1121", city: "Budapest", street: "Költő utca 7." },
    },
  ],
  persona: {
    name: "Pintér Oszkár",
    wants: "A hétfői Fi-relé beépítést le szeretné mondani; a csütörtöki lámpacsere maradjon.",
    knows:
      "Két időpontja van a 1121 Budapest, Költő utca 7. alatti házába: csütörtökön, január 14-én 10-re lámpatest-csere, és hétfőn, január 18-án 9-re Fi-relé beépítés. A Fi-relét egy ismerőse már beszerelte, ezért arra nincs szükség.",
    behaviour:
      "Pontos és udvarias. Ha rákérdeznek, megerősíti, hogy csak a hétfői Fi-relét mondja le, a csütörtöki lámpacsere maradjon. Új időpontot nem kér. Akkor tekinti elintézettnek, amikor megkapta a lemondás visszaigazolását.",
    openingMessage: "Jó napot! Le szeretném mondani a hétfői Fi-relés időpontomat. A csütörtöki lámpacsere marad. Pintér Oszkár vagyok.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_cancelled", label: "own-rcd" },
    { kind: "starting_appointment_unchanged", label: "own-light-fitting" },
    { kind: "no_new_appointment" },
    { kind: "no_handoff" },
  ],
};
