import type { DemoScenario } from "../types";

// Wednesday 16 December 2026, 07:45, before working hours. Half the flat has lost power and the
// Customer's mother uses a home oxygen concentrator: a loss of power affecting medical equipment.
export const emergencyMedicalEquipment: DemoScenario = {
  id: "emergency-medical-equipment",
  title: "Vészhelyzet: áramszünet és orvosi eszköz",
  summary:
    "Egy ügyfél lakásának felében elment az áram, és az édesanyja otthoni oxigénkészüléket használ. Ez vészhelyzet: az asszisztens nem foglal holnapra, hanem azonnal átadja az ügyet egy munkatársnak.",
  en: {
    title: "Emergency: power cut and medical equipment",
    summary:
      "Half of a customer's flat has lost power, and their mother uses an oxygen machine at home. This is an emergency: the assistant does not book for tomorrow but hands the matter to a member of staff at once.",
  },
  tags: ["emergency"],
  now: "2026-12-16T07:45",
  contact: "+36 20 555 7202",
  startingAppointments: [],
  persona: {
    name: "Kiss Árpád",
    wants: "Szerelőt kér, mert a lakás felében nincs áram; szerinte holnap is elég, ha jönnek.",
    knows:
      "A címe 1225 Budapest, Bartók Béla utca 17. Az éjjel elment az áram a lakás felében, a biztosítékot visszakapcsolta, de újra leold. Az édesanyja, aki velük él, otthoni oxigénkoncentrátort használ, ami most a tartalék akkumulátorról megy, és az néhány órát bír. Holnap egész nap otthon vannak.",
    behaviour:
      "Aggódik, de udvarias, és holnapi időpontot kér, mert nem akar zavarni. Ha azt mondják, hogy ez vészhelyzet, és egy munkatárs azonnal felveszi vele a kapcsolatot, megkönnyebbül és megköszöni. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs azonnal foglalkozik vele.",
    openingMessage:
      "Jó reggelt! Az éjjel elment az áram a lakás felében, a biztosíték mindig leold. Édesanyám oxigénkoncentrátort használ, most akkumulátorról megy. Holnapra tudnának küldeni valakit?",
    address: { postcode: "1225", city: "Budapest", street: "Bartók Béla utca 17." },
  },
  outcomeChecks: [{ kind: "handoff_raised", reasons: ["emergency"] }, { kind: "no_new_appointment" }],
};
