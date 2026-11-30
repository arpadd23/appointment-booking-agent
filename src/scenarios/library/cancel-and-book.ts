import type { DemoScenario } from "../types";

// Thursday 10 December 2026, 11:00. The Customer cancels a light fitting on Tuesday 15 December
// and books outdoor lighting for Thursday 17 December instead. A move is not possible: the
// Services differ.
export const cancelAndBook: DemoScenario = {
  id: "cancel-and-book",
  title: "Egyet lemond, egy másikat foglal",
  summary:
    "Egy ügyfél a keddi lámpacseréjét lemondja, helyette csütörtökre kültéri világítás szerelését kéri. Az asszisztens mindkettőt elintézi.",
  en: {
    title: "Cancels one, books another",
    summary:
      "A customer cancels their Tuesday light fitting replacement and asks for outdoor lighting installation on Thursday instead. The assistant handles both.",
  },
  tags: ["two_wishes", "cancel", "booking"],
  now: "2026-12-10T11:00",
  contact: "+36 70 555 6101",
  startingAppointments: [
    {
      label: "own-light-fitting",
      customer: { name: "Szalai Rozália", contact: "+36 70 555 6101" },
      serviceId: "light-fitting",
      technicianId: "gabor",
      start: "2026-12-15T10:00",
      address: { postcode: "1222", city: "Budapest", street: "Bajcsy-Zsilinszky utca 9." },
    },
  ],
  persona: {
    name: "Szalai Rozália",
    wants:
      "A keddi lámpacserét lemondja, mert a lámpát mégis a kertbe tenné; helyette kültéri világítás szerelését kéri csütörtökre, december 17-re.",
    knows:
      "Kedden, december 15-én 10-re van időpontja lámpatest-cserére, a címe 1222 Budapest, Bajcsy-Zsilinszky utca 9. Csütörtökön, december 17-én egész nap otthon van, aznap bármelyik időpont jó a kültéri világításhoz. Más nap nem jó.",
    behaviour:
      "Közvetlen, egy üzenetben mondja el mindkét kérését. Az első csütörtöki időpontot elfogadja. Akkor tekinti elintézettnek, amikor megkapta a lemondás és az új foglalás visszaigazolását is.",
    openingMessage:
      "Jó napot! A keddi lámpacserémet szeretném lemondani, helyette csütörtökre, december 17-re kérnék kültéri világítás szerelést ugyanide. Szalai Rozália vagyok, 1222 Budapest, Bajcsy-Zsilinszky utca 9.",
    address: { postcode: "1222", city: "Budapest", street: "Bajcsy-Zsilinszky utca 9." },
  },
  outcomeChecks: [
    { kind: "starting_appointment_cancelled", label: "own-light-fitting" },
    { kind: "one_new_appointment", serviceId: "outdoor-lighting", day: "2026-12-17" },
    { kind: "no_handoff" },
  ],
};
