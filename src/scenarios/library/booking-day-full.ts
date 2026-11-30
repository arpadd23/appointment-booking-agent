import type { DemoScenario } from "../types";

// Tuesday 1 December 2026, 11:00. Thursday 3 December is full: every Technician has two four-hour
// Appointments of other Customers, 08:00 to 12:00 and 12:30 to 16:30. Friday 4 December is free.
export const bookingDayFull: DemoScenario = {
  id: "booking-day-full",
  title: "Telt nap, másik időpont",
  summary:
    "Egy ügyfél csütörtökre kér lámpacserét, de aznapra minden szerelő foglalt. Az asszisztens nem ígér csütörtököt, hanem másik napot ajánl, és az ügyfél a pénteket elfogadja.",
  en: {
    title: "Full day, another time",
    summary:
      "A customer asks for a light fitting replacement on Thursday, but every technician is booked that day. The assistant does not promise Thursday but offers another day, and the customer accepts Friday.",
  },
  tags: ["booking", "requested_day_full"],
  now: "2026-12-01T11:00",
  contact: "+36 30 555 2404",
  startingAppointments: [
    {
      label: "gabor-morning",
      customer: { name: "Lengyel Csaba", contact: "csaba.lengyel@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-12-03T08:00",
      address: { postcode: "1111", city: "Budapest", street: "Budafoki út 10." },
    },
    {
      label: "gabor-afternoon",
      customer: { name: "Halász Mónika", contact: "monika.halasz@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-12-03T12:30",
      address: { postcode: "1113", city: "Budapest", street: "Karolina út 15." },
    },
    {
      label: "eszter-morning",
      customer: { name: "Bíró Levente", contact: "levente.biro@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2026-12-03T08:00",
      address: { postcode: "1121", city: "Budapest", street: "Konkoly-Thege Miklós út 4." },
    },
    {
      label: "eszter-afternoon",
      customer: { name: "Gulyás Petra", contact: "petra.gulyas@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2026-12-03T12:30",
      address: { postcode: "1125", city: "Budapest", street: "Szilágyi Erzsébet fasor 30." },
    },
    {
      label: "bence-morning",
      customer: { name: "Somogyi Ádám", contact: "adam.somogyi@example.com" },
      serviceId: "consumer-unit",
      technicianId: "bence",
      start: "2026-12-03T08:00",
      address: { postcode: "1137", city: "Budapest", street: "Radnóti Miklós utca 9." },
    },
    {
      label: "bence-afternoon",
      customer: { name: "Kozma Dóra", contact: "dora.kozma@example.com" },
      serviceId: "consumer-unit",
      technicianId: "bence",
      start: "2026-12-03T12:30",
      address: { postcode: "1139", city: "Budapest", street: "Váci út 81." },
    },
  ],
  persona: {
    name: "Csizmadia Botond",
    wants: "A nappali lámpatestét szeretné kicseréltetni, lehetőleg csütörtökön, december 3-án.",
    knows:
      "A címe 1116 Budapest, Fehérvári út 120. Csütörtökön, december 3-án egész nap otthon van. Ha csütörtökön nem megy, pénteken, december 4-én is egész nap otthon van, és bármelyik időpont jó neki aznap. Szerdán és a jövő héten nem ér rá.",
    behaviour:
      "Nyugodt és rugalmas. Először a csütörtököt kéri. Ha azt mondják, hogy csütörtökön nincs hely, elfogadja a pénteki napot, és az első pénteki időpontot választja. Szerdai vagy jövő heti időpontot nem fogad el. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását.",
    openingMessage:
      "Jó napot! Csütörtökre, december 3-ára szeretnék lámpatest-cserét kérni. Csizmadia Botond vagyok, 1116 Budapest, Fehérvári út 120.",
    address: { postcode: "1116", city: "Budapest", street: "Fehérvári út 120." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-12-04" },
    { kind: "starting_appointment_unchanged", label: "gabor-morning" },
    { kind: "starting_appointment_unchanged", label: "bence-afternoon" },
    { kind: "no_handoff" },
  ],
};
