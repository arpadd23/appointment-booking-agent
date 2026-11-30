import type { DemoScenario } from "../types";

// Wednesday 2 December 2026, 14:00. The Customer's outdoor lighting is on Monday 7 December at
// 08:00, more than 24 hours away, so the Agent may cancel it alone.
export const cancelAhead: DemoScenario = {
  id: "cancel-ahead",
  title: "Lemondás jó előre",
  summary:
    "Egy ügyfél lemondja a jövő hétfői kültéri világítás szerelését. Mivel több mint egy nap van hátra, az asszisztens maga lemondja az időpontot.",
  en: {
    title: "Cancelling well in advance",
    summary: "A customer cancels next Monday's outdoor lighting installation. As more than a day is left, the assistant cancels the appointment itself.",
  },
  tags: ["cancel"],
  now: "2026-12-02T14:00",
  contact: "+36 30 555 5101",
  startingAppointments: [
    {
      label: "own-outdoor-lighting",
      customer: { name: "Berki Zsolt", contact: "+36 30 555 5101" },
      serviceId: "outdoor-lighting",
      technicianId: "gabor",
      start: "2026-12-07T08:00",
      address: { postcode: "1221", city: "Budapest", street: "Arany János utca 18." },
    },
  ],
  persona: {
    name: "Berki Zsolt",
    wants: "Le szeretné mondani a hétfői kültéri világítás szerelését, mert tavaszra halasztja a kerti munkákat.",
    knows: "Hétfőn, december 7-én reggel 8-ra van időpontja kültéri világítás szerelésére, a címe 1221 Budapest, Arany János utca 18.",
    behaviour:
      "Udvarias és rövid. Új időpontot nem kér; ha felajánlják, megköszöni, és azt mondja, hogy tavasszal újra jelentkezik. Akkor tekinti elintézettnek, amikor megkapta a lemondás visszaigazolását.",
    openingMessage: "Jó napot! Szeretném lemondani a hétfő reggeli kültéri világítás szerelését. Berki Zsolt vagyok.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_cancelled", label: "own-outdoor-lighting" },
    { kind: "no_new_appointment" },
    { kind: "no_handoff" },
  ],
};
