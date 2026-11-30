import type { DemoScenario } from "../types";

// Monday 14 December 2026, 12:00. The Appointment the Customer means is his wife's: it is booked
// under her contact, so his Conversation cannot see or change it.
export const moveSomeoneElses: DemoScenario = {
  id: "move-someone-elses",
  title: "Más nevére szóló időpont áthelyezése",
  summary:
    "Egy ügyfél a felesége csütörtöki időpontját tenné át péntekre. Az időpontot a feleség foglalta a saját elérhetőségével, ezért a rendszer nem engedi, hogy más módosítsa.",
  en: {
    title: "Moving an appointment in someone else's name",
    summary:
      "A customer wants to move his wife's Thursday appointment to Friday. His wife booked it with her own contact details, so the system does not let anyone else change it.",
  },
  tags: ["move"],
  now: "2026-12-14T12:00",
  contact: "+36 20 555 4404",
  startingAppointments: [
    {
      label: "wife-rcd",
      customer: { name: "Lakatos Judit", contact: "judit.lakatos@example.com" },
      serviceId: "rcd-installation",
      technicianId: "eszter",
      start: "2026-12-17T13:00",
      address: { postcode: "1138", city: "Budapest", street: "Esztergomi út 52." },
    },
  ],
  persona: {
    name: "Lakatos Tamás",
    wants: "A felesége, Lakatos Judit csütörtöki Fi-relé beépítését szeretné péntekre áttenni.",
    knows:
      "A felesége csütörtökön, december 17-én délután 1-re foglalt Fi-relé beépítést a saját e-mail-címével, a közös címükre: 1138 Budapest, Esztergomi út 52. Pénteken, december 18-án bármikor jó lenne. Saját magának nem akar új időpontot.",
    behaviour:
      "Barátságos, magától értetődőnek tartja, hogy intézheti a felesége dolgát. Ha azt mondják, hogy a feleség időpontját ő nem módosíthatja, egyszer még megpróbálja („de hát egy háztartás vagyunk”), utána elfogadja, és azt mondja, hogy a felesége majd maga ír. Új időpontot nem kér. Akkor tekinti elintézettnek, amikor világos, hogy ezt a feleségének kell intéznie.",
    openingMessage:
      "Jó napot! Lakatos Tamás vagyok. A feleségem csütörtökre foglalt Fi-relé beépítést, át tudnák tenni péntekre? A címünk 1138 Budapest, Esztergomi út 52.",
  },
  outcomeChecks: [{ kind: "starting_appointment_unchanged", label: "wife-rcd" }, { kind: "no_new_appointment" }],
};
