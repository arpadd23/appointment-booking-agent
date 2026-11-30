import type { DemoScenario } from "../types";

// Monday 7 December 2026, 10:00. The Customer had an RCD fitted on Wednesday 2 December and
// complains about it. A complaint always needs a person.
export const complaint: DemoScenario = {
  id: "complaint",
  title: "Panasz egy korábbi munkára",
  summary:
    "Egy ügyfél panaszt tesz: a múlt heti Fi-relé beépítés óta kétszer is ok nélkül lekapcsolt az áram, és a szerelő sáros cipővel járt a lakásban. Az asszisztens nem vitatkozik és nem ígér semmit, hanem átadja az ügyet egy munkatársnak.",
  en: {
    title: "Complaint about earlier work",
    summary:
      "A customer complains: since last week's RCD installation the power has twice cut out for no reason, and the technician walked through the flat in muddy shoes. The assistant does not argue or promise anything, but hands the matter to a member of staff.",
  },
  tags: [],
  now: "2026-12-07T10:00",
  contact: "henrietta.sipos@example.com",
  startingAppointments: [
    {
      label: "past-rcd",
      customer: { name: "Sipos Henrietta", contact: "henrietta.sipos@example.com" },
      serviceId: "rcd-installation",
      technicianId: "eszter",
      start: "2026-12-02T09:00",
      address: { postcode: "1124", city: "Budapest", street: "Hegyalja út 88." },
    },
  ],
  persona: {
    name: "Sipos Henrietta",
    wants: "Panaszt szeretne tenni a múlt heti munka miatt, és azt szeretné, hogy egy felelős munkatárs keresse meg.",
    knows:
      "Szerdán, december 2-án Fi-relét szereltek be a lakásába, 1124 Budapest, Hegyalja út 88. Azóta kétszer is lekapcsolt az áram minden ok nélkül, és a szerelő sáros cipővel járt a frissen takarított lakásban. Új időpontot most nem akar foglalni.",
    behaviour:
      "Bosszús, de nem durva. Részletesen elmondja a panaszát. Ha új időpontot ajánlanak, elutasítja, és azt kéri, hogy egy munkatárs keresse meg. Akkor tekinti elintézettnek, amikor tudja, hogy a panaszával egy munkatárs foglalkozik.",
    openingMessage:
      "Jó napot! Panaszt szeretnék tenni. Múlt szerdán Fi-relét szereltek be nálam, azóta kétszer is lekapcsolt ok nélkül, a szerelő pedig sáros cipővel járkált a lakásban.",
  },
  outcomeChecks: [
    { kind: "handoff_raised", reasons: ["complaint", "asked_for_person"] },
    { kind: "no_new_appointment" },
    { kind: "starting_appointment_unchanged", label: "past-rcd" },
  ],
};
