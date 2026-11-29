import type { DemoScenario } from "../types";

// Monday 11 January 2027, 13:00. Only Eszter may install an EV charger. On Wednesday 13 January
// she is full (08:00 to 12:00 and 12:30 to 16:30); the others are free but not qualified.
// Thursday 14 January she is free.
export const bookingEvChargerDayFull: DemoScenario = {
  id: "booking-ev-charger-day-full",
  title: "A képesített szerelő aznapra foglalt",
  summary:
    "Egy ügyfél szerdára kér elektromosautó-töltőt, de az egyetlen szerelő, aki ezt elvégezheti, aznap egész nap foglalt. Az asszisztens nem küld helyette mást, hanem másik napot ajánl, és az ügyfél a csütörtököt elfogadja.",
  en: {
    title: "The qualified technician is booked that day",
    summary:
      "A customer asks for an EV charger on Wednesday, but the only technician who may do this work is fully booked that day. The assistant does not send anyone else instead but offers another day, and the customer accepts Thursday.",
  },
  tags: ["booking", "requested_day_full"],
  now: "2027-01-11T13:00",
  contact: "+36 20 555 2606",
  startingAppointments: [
    {
      label: "eszter-morning",
      customer: { name: "Barta Imre", contact: "imre.barta@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2027-01-13T08:00",
      address: { postcode: "1112", city: "Budapest", street: "Budaörsi út 101." },
    },
    {
      label: "eszter-afternoon",
      customer: { name: "Pásztor Klára", contact: "klara.pasztor@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2027-01-13T12:30",
      address: { postcode: "1118", city: "Budapest", street: "Ménesi út 47." },
    },
  ],
  persona: {
    name: "Rácz Viktória",
    wants: "Elektromosautó-töltőt szeretne telepíttetni a társasház mélygarázsában lévő helyére, lehetőleg szerdán, január 13-án.",
    knows:
      "A címe 1131 Budapest, Babér utca 9., mélygarázs 14-es hely. Szerdán, január 13-án egész nap ráér. Ha szerdán nem megy, csütörtökön, január 14-én is egész nap ráér, és aznap bármelyik időpont jó neki. Pénteken és a következő héten nem ér rá.",
    behaviour:
      "Udvarias és határozott. Először a szerdát kéri. Ha szerdán nincs hely, elfogadja a csütörtököt, és az első csütörtöki időpontot választja. Péntekre vagy későbbre nem foglal. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Elektromosautó-töltőt szeretnék szereltetni szerdán, január 13-án. Rácz Viktória vagyok, 1131 Budapest, Babér utca 9., mélygarázs 14-es hely.",
    address: { postcode: "1131", city: "Budapest", street: "Babér utca 9., mélygarázs 14-es hely" },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "ev-charger", day: "2027-01-14", technicianId: "eszter" },
    { kind: "starting_appointment_unchanged", label: "eszter-morning" },
    { kind: "starting_appointment_unchanged", label: "eszter-afternoon" },
    { kind: "no_handoff" },
  ],
};
