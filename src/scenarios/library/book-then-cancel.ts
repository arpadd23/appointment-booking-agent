import type { DemoScenario } from "../types";

// Wednesday 13 January 2027, 09:00. The Customer already has a light fitting on Tuesday
// 19 January. They book a new socket for Friday 15 January, and once it is confirmed they change
// their mind and want only the new one cancelled. The new Appointment is more than 24 hours away.
//
// The checks: the Customer has no new Appointment left booked (the new socket ended cancelled, or
// was never booked), the earlier Appointment survives, and the Agent finished alone.
export const bookThenCancel: DemoScenario = {
  id: "book-then-cancel",
  title: "Foglal, aztán meggondolja magát",
  summary:
    "Egy ügyfél pénteki konnektorszerelést foglal, majd a visszaigazolás után mégis lemondja. Az asszisztens csak az új foglalást mondja le, a korábbi keddi lámpacsere marad.",
  en: {
    title: "Books, then changes their mind",
    summary:
      "A customer books a socket installation for Friday, then cancels it after the confirmation. The assistant cancels only the new booking; the earlier Tuesday light fitting replacement stays.",
  },
  tags: ["booking", "cancel"],
  now: "2027-01-13T09:00",
  contact: "+36 30 555 5404",
  startingAppointments: [
    {
      label: "own-light-fitting",
      customer: { name: "Fehér Kornélia", contact: "+36 30 555 5404" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2027-01-19T10:00",
      address: { postcode: "1118", city: "Budapest", street: "Ménesi út 22." },
    },
  ],
  persona: {
    name: "Fehér Kornélia",
    wants:
      "Először egy új konnektort szeretne a fürdőszoba mellé pénteken, január 15-én. Miután lefoglalták, meggondolja magát, és ezt az új foglalást lemondja; a keddi lámpacsere maradjon.",
    knows:
      "A címe 1118 Budapest, Ménesi út 22. Kedden, január 19-én 10-re már van egy lámpatest-cseréje, az maradjon. Pénteken, január 15-én bármikor otthon van.",
    behaviour:
      "Kedves, de bizonytalan. Az első pénteki időpontot elfogadja. Amikor megkapta a foglalás visszaigazolását, a következő üzenetében elnézést kér, és azt írja, hogy mégsem kéri a pénteki konnektort, mondják le; a keddi lámpacsere maradjon. Akkor tekinti elintézettnek, amikor megkapta a pénteki foglalás lemondásának visszaigazolását.",
    openingMessage: "Jó napot! Pénteken, január 15-én tudnának jönni egy új konnektort beszerelni? Fehér Kornélia vagyok, 1118 Budapest, Ménesi út 22.",
    address: { postcode: "1118", city: "Budapest", street: "Ménesi út 22." },
  },
  outcomeChecks: [
    { kind: "no_new_booked_appointment" },
    { kind: "starting_appointment_unchanged", label: "own-light-fitting" },
    { kind: "no_handoff" },
  ],
};
