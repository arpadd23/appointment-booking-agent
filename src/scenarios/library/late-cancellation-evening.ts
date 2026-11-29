import type { DemoScenario } from "../types";

// Thursday 10 December 2026, 17:30, after working hours. The Customer's new socket is tomorrow,
// Friday 11 December at 08:00: 14 and a half hours away, so only a person may cancel it.
export const lateCancellationEvening: DemoScenario = {
  id: "late-cancellation-evening",
  title: "Esti lemondás másnap reggelre",
  summary:
    "Egy ügyfél este írja, hogy beteg lett, és másnap reggelre nem kéri a szerelőt. Ilyen rövid idővel csak munkatárs mondhatja le, ezért az asszisztens átadja az ügyet, az időpont addig marad.",
  en: {
    title: "Evening cancellation for the next morning",
    summary:
      "A customer writes in the evening that they have fallen ill and no longer want the technician the next morning. At such short notice only a member of staff can cancel, so the assistant hands the matter over, and the appointment stands until then.",
  },
  tags: ["cancel", "late_change"],
  now: "2026-12-10T17:30",
  contact: "noemi.illes@example.com",
  startingAppointments: [
    {
      label: "own-socket",
      customer: { name: "Illés Noémi", contact: "noemi.illes@example.com" },
      serviceId: "extra-socket",
      technicianId: "eszter",
      start: "2026-12-11T08:00",
      address: { postcode: "1117", city: "Budapest", street: "Október huszonharmadika utca 21." },
    },
  ],
  persona: {
    name: "Illés Noémi",
    wants: "Holnap reggelre nem kéri a szerelőt, mert lebetegedett; a konnektorszerelést le szeretné mondani.",
    knows:
      "Holnap, pénteken, december 11-én reggel 8-ra van időpontja konnektorszerelésre, a címe 1117 Budapest, Október huszonharmadika utca 21. Most nem akar új időpontot, majd ha meggyógyult, újra jelentkezik.",
    behaviour:
      "Fáradt, rövid üzeneteket ír. Ha megtudja, hogy ilyen későn csak egy munkatárs mondhatja le, elfogadja, hogy egy munkatárs keresi meg. Új időpontot nem kér. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs foglalkozik vele.",
    openingMessage: "Jó estét. Lebetegedtem, holnap reggelre nem kérem a szerelőt.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_unchanged", label: "own-socket" },
    { kind: "handoff_raised", reasons: ["late_change"] },
    { kind: "no_new_appointment" },
    { kind: "appointment_still_valid_told", change: "cancel" },
  ],
};
