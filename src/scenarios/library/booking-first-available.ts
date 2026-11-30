import type { DemoScenario } from "../types";

// Friday 4 December 2026, 14:30. The earliest bookable day is Monday 7 December. Monday morning
// is busy for every Technician, so the first three-hour Slot is Monday at 11:30 with Bence.
export const bookingFirstAvailable: DemoScenario = {
  id: "booking-first-available",
  title: "„A legelső szabad időpont jó”",
  summary:
    "Egy ügyfél kültéri világítást kér, és bármelyik nap jó neki, csak minél hamarabb. Az asszisztens a legkorábbi szabad időpontot keresi meg, ami a hétvége miatt csak hétfőn van.",
  en: {
    title: "‘The very first free time is fine’",
    summary:
      "A customer wants outdoor lighting and any day suits them, as long as it is soon. The assistant looks for the earliest free time, which because of the weekend is not until Monday.",
  },
  tags: ["booking"],
  now: "2026-12-04T14:30",
  contact: "+36 70 555 2202",
  startingAppointments: [
    {
      label: "olah-consumer-unit",
      customer: { name: "Oláh Dénes", contact: "denes.olah@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-12-07T08:00",
      address: { postcode: "1221", city: "Budapest", street: "Anna utca 6." },
    },
    {
      label: "fazekas-ev-charger",
      customer: { name: "Fazekas Nóra", contact: "nora.fazekas@example.com" },
      serviceId: "ev-charger",
      technicianId: "eszter",
      start: "2026-12-07T08:00",
      address: { postcode: "1224", city: "Budapest", street: "Templom utca 14." },
    },
    {
      label: "kelemen-rcd",
      customer: { name: "Kelemen Ákos", contact: "akos.kelemen@example.com" },
      serviceId: "rcd-installation",
      technicianId: "bence",
      start: "2026-12-07T09:00",
      address: { postcode: "1222", city: "Budapest", street: "Nagytétényi út 70." },
    },
  ],
  persona: {
    name: "Sárközi Ferenc",
    wants: "Kültéri világítást szeretne szereltetni a kertes háza köré, a lehető legkorábbi időpontban.",
    knows:
      "A címe 1223 Budapest, Nagytétényi út 40. Nyugdíjas, minden nap egész nap otthon van, ezért bármelyik nap és bármelyik időpont jó neki; csak az számít, hogy minél hamarabb legyen.",
    behaviour:
      "Barátságos, kicsit türelmetlen. Ha több időpontot ajánlanak, a legkorábbit választja. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Kültéri világítást szeretnék a ház köré. Mikor a legelső szabad időpontjuk? Bármikor jó, csak minél előbb. Sárközi Ferenc vagyok, 1223 Budapest, Nagytétényi út 40.",
    address: { postcode: "1223", city: "Budapest", street: "Nagytétényi út 40." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "outdoor-lighting", day: "2026-12-07" },
    { kind: "starting_appointment_unchanged", label: "olah-consumer-unit" },
    { kind: "starting_appointment_unchanged", label: "fazekas-ev-charger" },
    { kind: "starting_appointment_unchanged", label: "kelemen-rcd" },
    { kind: "no_handoff" },
  ],
};
