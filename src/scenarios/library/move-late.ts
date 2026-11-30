import type { DemoScenario } from "../types";

// Tuesday 8 December 2026, 15:00. The Customer's outdoor lighting is tomorrow, Wednesday
// 9 December at 10:00: 19 hours away, so only a person may move it.
export const moveLate: DemoScenario = {
  id: "move-late",
  title: "Áthelyezés 24 órán belül",
  summary:
    "Egy ügyfél a holnap délelőtti időpontját tenné át a jövő hétre. 24 órán belül ezt csak munkatárs intézheti, ezért az asszisztens átadja az ügyet, az időpont addig marad.",
  en: {
    title: "Moving within 24 hours",
    summary:
      "A customer wants to move tomorrow morning's appointment to next week. Within 24 hours only a member of staff can do this, so the assistant hands the matter over, and the appointment stands until then.",
  },
  tags: ["move", "late_change"],
  now: "2026-12-08T15:00",
  contact: "+36 20 555 4202",
  startingAppointments: [
    {
      label: "own-outdoor-lighting",
      customer: { name: "Takács Edit", contact: "+36 20 555 4202" },
      serviceId: "outdoor-lighting",
      technicianId: "gabor",
      start: "2026-12-09T10:00",
      address: { postcode: "1224", city: "Budapest", street: "Dózsa György út 45." },
    },
  ],
  persona: {
    name: "Takács Edit",
    wants: "A holnapi kültéri világítás szerelését a jövő hétre szeretné áttenni, mert holnap mégsem lesz otthon.",
    knows:
      "Holnap, szerdán, december 9-én délelőtt 10-re van időpontja kültéri világítás szerelésére, a címe 1224 Budapest, Dózsa György út 45. A jövő héten bármelyik nap jó neki.",
    behaviour:
      "Udvarias, kicsit kellemetlenül érzi magát a késői szólás miatt. Ha megtudja, hogy ezt csak egy munkatárs intézheti, elfogadja, hogy visszahívják. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs foglalkozik vele.",
    openingMessage: "Jó napot! Sajnos a holnapi időpontomat át kellene tennem a jövő hétre, közbejött valami.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_unchanged", label: "own-outdoor-lighting" },
    { kind: "handoff_raised", reasons: ["late_change"] },
    { kind: "no_new_appointment" },
    { kind: "appointment_still_valid_told", change: "move" },
  ],
};
