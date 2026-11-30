import type { DemoScenario } from "../types";

// Wednesday 9 December 2026, 10:00. An EV charger (four hours) needs a qualification only Eszter
// has. On Monday 14 December she has a one-hour Appointment at 14:00, so she is free 08:00 to 13:30.
export const bookingEvCharger: DemoScenario = {
  id: "booking-ev-charger",
  title: "Elektromosautó-töltő: csak egy szerelő végezheti",
  summary:
    "Egy ügyfél elektromosautó-töltőt szereltetne hétfőn. Ehhez külön képesítés kell, ami csak egy szerelőnek van, ezért csak az ő szabad idejéből lehet foglalni.",
  en: {
    title: "EV charger: only one technician may do it",
    summary:
      "A customer wants an EV charger installed on Monday. This needs a separate qualification that only one technician has, so only that technician's free time can be booked.",
  },
  tags: ["booking"],
  now: "2026-12-09T10:00",
  contact: "+36 70 555 2505",
  startingAppointments: [
    {
      label: "vincze-rcd",
      customer: { name: "Vincze Márta", contact: "marta.vincze@example.com" },
      serviceId: "rcd-installation",
      technicianId: "gabor",
      start: "2026-12-14T08:00",
      address: { postcode: "1126", city: "Budapest", street: "Kiss János altábornagy utca 41." },
    },
    {
      label: "antal-light-fitting",
      customer: { name: "Antal Zsuzsanna", contact: "zsuzsanna.antal@example.com" },
      serviceId: "light-fitting",
      technicianId: "eszter",
      start: "2026-12-14T14:00",
      address: { postcode: "1124", city: "Budapest", street: "Csörsz utca 25." },
    },
  ],
  persona: {
    name: "Major Dániel",
    wants: "Elektromosautó-töltőt szeretne telepíttetni a garázsába hétfőn, december 14-én.",
    knows:
      "A címe 1124 Budapest, Németvölgyi út 60., a garázs a ház mellett van. Hétfőn, december 14-én egész nap otthon dolgozik, aznap bármelyik időpont jó neki. Más napon nem ér rá.",
    behaviour:
      "Lényegre törő, műszaki kérdéseket nem tesz fel. Az első hétfői időpontot elfogadja. Ha más napot ajánlanak, azt mondja, hogy csak hétfő jó. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Üdvözlöm! Elektromosautó-töltőt szeretnék telepíttetni a garázsba hétfőn, december 14-én. Major Dániel vagyok, 1124 Budapest, Németvölgyi út 60.",
    address: { postcode: "1124", city: "Budapest", street: "Németvölgyi út 60." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "ev-charger", day: "2026-12-14", technicianId: "eszter" },
    { kind: "starting_appointment_unchanged", label: "vincze-rcd" },
    { kind: "starting_appointment_unchanged", label: "antal-light-fitting" },
    { kind: "no_handoff" },
  ],
};
