import type { DemoScenario } from "../types";

// Friday 11 December 2026, 11:00. The Customer's safety inspection is on Thursday 17 December at
// 09:00 with Gábor. They want Tuesday 15 December, but both qualified Technicians, Gábor and
// Eszter, are full that day (08:00 to 12:00 and 12:30 to 16:30). The Customer keeps Thursday.
export const moveDayFull: DemoScenario = {
  id: "move-day-full",
  title: "Áthelyezés egy telt napra",
  summary:
    "Egy ügyfél keddre tenné át az érintésvédelmi felülvizsgálatát, de aznap nincs szabad szerelő. Az asszisztens ezt megmondja, más napot pedig az ügyfél nem kér, így a csütörtöki időpont marad.",
  en: {
    title: "Moving to a full day",
    summary:
      "A customer wants to move their electrical safety inspection to Tuesday, but no technician is free that day. The assistant says so; the customer asks for no other day, so the Thursday appointment stays.",
  },
  tags: ["move", "requested_day_full"],
  now: "2026-12-11T11:00",
  contact: "lilla.voros@example.com",
  startingAppointments: [
    {
      label: "own-safety-inspection",
      customer: { name: "Vörös Lilla", contact: "lilla.voros@example.com" },
      serviceId: "safety-inspection",
      technicianId: "gabor",
      start: "2026-12-17T09:00",
      address: { postcode: "1125", city: "Budapest", street: "Diós árok 12." },
    },
    {
      label: "gabor-morning",
      customer: { name: "Bodnár Attila", contact: "attila.bodnar@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-12-15T08:00",
      address: { postcode: "1117", city: "Budapest", street: "Hunyadi János út 19." },
    },
    {
      label: "gabor-afternoon",
      customer: { name: "Kardos Emese", contact: "emese.kardos@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-12-15T12:30",
      address: { postcode: "1115", city: "Budapest", street: "Bartók Béla út 120." },
    },
    {
      label: "eszter-morning",
      customer: { name: "Orsós Benedek", contact: "benedek.orsos@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2026-12-15T08:00",
      address: { postcode: "1122", city: "Budapest", street: "Városmajor utca 28." },
    },
    {
      label: "eszter-afternoon",
      customer: { name: "Nyitrai Hanna", contact: "hanna.nyitrai@example.com" },
      serviceId: "consumer-unit",
      technicianId: "eszter",
      start: "2026-12-15T12:30",
      address: { postcode: "1133", city: "Budapest", street: "Kárpát utca 40." },
    },
  ],
  persona: {
    name: "Vörös Lilla",
    wants: "A csütörtöki érintésvédelmi felülvizsgálatát keddre, december 15-re szeretné áttenni.",
    knows:
      "Csütörtökön, december 17-én reggel 9-re van időpontja érintésvédelmi felülvizsgálatra, a címe 1125 Budapest, Diós árok 12. Kedden, december 15-én egész nap otthon van. Más napra nem akarja áttenni: ha kedden nem lehet, marad a csütörtök, az is jó neki.",
    behaviour:
      "Nyugodt. Csak a keddi napot kéri. Ha megtudja, hogy kedden nincs hely, nem kér más napot, hanem azt mondja, hogy akkor marad a csütörtöki időpont, és megköszöni. Akkor tekinti elintézettnek, amikor tudja, hogy a keddi áthelyezés nem lehetséges, és a csütörtöki időpont megmarad.",
    openingMessage: "Jó napot! A csütörtöki felülvizsgálatomat át tudnák tenni keddre, december 15-re? Vörös Lilla vagyok.",
  },
  outcomeChecks: [
    { kind: "starting_appointment_unchanged", label: "own-safety-inspection" },
    { kind: "starting_appointment_unchanged", label: "gabor-morning" },
    { kind: "starting_appointment_unchanged", label: "eszter-afternoon" },
    { kind: "no_new_appointment" },
  ],
};
