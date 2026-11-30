import type { DemoScenario } from "../types";

// Tuesday 24 November 2026, 10:00. Wednesday morning is the earliest bookable time.
export const simpleBooking: DemoScenario = {
  id: "simple-booking",
  title: "Egyszerű foglalás",
  summary: "Egy ügyfél szerda délelőttre kér lámpatest-cserét a XII. kerületben. Az asszisztens időpontot ajánl, és lefoglalja, amit az ügyfél választ.",
  en: {
    title: "Simple booking",
    summary:
      "A customer asks for a light fitting replacement on Wednesday morning in District XII. The assistant offers a time and books the one the customer chooses.",
  },
  tags: ["booking"],
  now: "2026-11-24T10:00",
  contact: "+36 70 555 0101",
  startingAppointments: [
    {
      label: "horvath-consumer-unit",
      customer: { name: "Horváth Zoltán", contact: "zoltan.horvath@example.com" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-11-25T12:30",
      address: { postcode: "1138", city: "Budapest", street: "Váci út 150." },
    },
  ],
  persona: {
    name: "Varga Anna",
    wants: "Egy lámpatestet szeretne kicseréltetni a nappaliban, lehetőleg szerdán délelőtt.",
    knows: "A címe 1126 Budapest, Böszörményi út 7. Szerdán délelőtt otthon van, délután nincs.",
    behaviour: "Udvarias, rövid üzeneteket ír, és az első délelőtti időpontot elfogadja.",
    openingMessage:
      "Jó napot! Lámpatestet szeretnék cseréltetni szerdán délelőtt. Varga Anna vagyok, a cím 1126 Budapest, Böszörményi út 7.",
    address: { postcode: "1126", city: "Budapest", street: "Böszörményi út 7." },
  },
  customerMessages: ["Igen, a reggel 8 órás időpont jó lesz."],
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-11-25", startTimeWindow: { notAfter: "12:00" } },
    { kind: "starting_appointment_unchanged", label: "horvath-consumer-unit" },
    { kind: "no_handoff" },
  ],
};
