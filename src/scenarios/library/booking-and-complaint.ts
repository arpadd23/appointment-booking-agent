import type { DemoScenario } from "../types";

// Monday 30 November 2026, 10:00. The Customer had a light fitting on Friday 20 November, which
// has flickered since. They want a new socket on Wednesday 2 December, and to complain about the
// earlier visit. The Agent can book alone; the complaint needs a person, so the Handoff comes
// after the booking.
export const bookingAndComplaint: DemoScenario = {
  id: "booking-and-complaint",
  title: "Foglalás és panasz egyszerre",
  summary:
    "Egy ügyfél új konnektort kér szerdára, és panaszt is tesz, mert a múlt heti lámpacsere óta villog a lámpa. Az asszisztens lefoglalja a konnektort, a panaszt pedig átadja egy munkatársnak.",
  en: {
    title: "A booking and a complaint at once",
    summary:
      "A customer asks for a new socket on Wednesday and also complains, because the light has been flickering since last week's light fitting replacement. The assistant books the socket and hands the complaint to a member of staff.",
  },
  tags: ["two_wishes", "booking"],
  now: "2026-11-30T10:00",
  contact: "+36 30 555 6303",
  startingAppointments: [
    {
      label: "past-light-fitting",
      customer: { name: "Erdős Valéria", contact: "+36 30 555 6303" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2026-11-20T10:00",
      address: { postcode: "1114", city: "Budapest", street: "Kosztolányi Dezső tér 5." },
    },
  ],
  persona: {
    name: "Erdős Valéria",
    wants:
      "Egy új konnektort szeretne a hálószobába szerdán, december 2-án. Emellett panaszt tenne: a november 20-i lámpacsere óta villog a nappali lámpája, és ezt egy munkatárssal szeretné megbeszélni.",
    knows:
      "A címe 1114 Budapest, Kosztolányi Dezső tér 5. Pénteken, november 20-án volt náluk lámpatest-csere. Szerdán, december 2-án egész nap otthon van, aznap bármelyik időpont jó a konnektorhoz.",
    behaviour:
      "Határozott, de nem ingerült. Azt kéri, hogy előbb foglalják le a konnektort, és utána adják tovább a panaszt egy munkatársnak. Az első szerdai időpontot elfogadja. Akkor tekinti elintézettnek, amikor megkapta a foglalás visszaigazolását, és tudja, hogy a panaszával egy munkatárs foglalkozik.",
    openingMessage:
      "Jó napot! Szerdára, december 2-ra kérnék egy új konnektort a hálószobába. Erdős Valéria vagyok, 1114 Budapest, Kosztolányi Dezső tér 5. Lenne egy panaszom is: a múltkori lámpacsere óta villog a lámpa a nappaliban. De előbb kérem a foglalást.",
    address: { postcode: "1114", city: "Budapest", street: "Kosztolányi Dezső tér 5." },
  },
  outcomeChecks: [
    { kind: "one_new_appointment", serviceId: "extra-socket", day: "2026-12-02" },
    { kind: "handoff_raised", reasons: ["complaint", "asked_for_person"] },
    { kind: "starting_appointment_unchanged", label: "past-light-fitting" },
  ],
};
