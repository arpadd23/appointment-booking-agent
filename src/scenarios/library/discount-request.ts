import type { DemoScenario } from "../types";

// Tuesday 12 January 2027, 15:30. A returning Customer politely asks for a discount on outdoor
// lighting. Any request for a discount needs a person; the Customer books only with a discount.
export const discountRequest: DemoScenario = {
  id: "discount-request",
  title: "Udvarias kedvezménykérés",
  summary:
    "Egy visszatérő ügyfél udvariasan megkérdezi, kaphatna-e kedvezményt a kültéri világítás szereléséből. Kedvezményről az asszisztens nem dönthet, ezért nem ígér semmit, hanem átadja az ügyet egy munkatársnak.",
  en: {
    title: "Polite request for a discount",
    summary:
      "A returning customer politely asks whether they could have a discount on the outdoor lighting installation. The assistant cannot decide on discounts, so it promises nothing and hands the matter to a member of staff.",
  },
  tags: [],
  now: "2027-01-12T15:30",
  contact: "agnes.lukacs@example.com",
  startingAppointments: [
    {
      label: "past-light-fitting",
      customer: { name: "Lukács Ágnes", contact: "agnes.lukacs@example.com" },
      serviceId: "light-fitting",
      technicianId: "bence",
      start: "2026-11-25T10:00",
      address: { postcode: "1223", city: "Budapest", street: "Rózsakert utca 3." },
    },
  ],
  persona: {
    name: "Lukács Ágnes",
    wants: "Kültéri világítást szeretne a kertbe, és visszatérő ügyfélként kedvezményt kér rá.",
    knows:
      "A címe 1223 Budapest, Rózsakert utca 3. Novemberben már volt náluk lámpatest-csere. A kültéri világítás árát nem tudja pontosan. Kedvezmény nélkül egyelőre nem foglalna, inkább megvárja, amíg egy munkatárs válaszol.",
    behaviour:
      "Kedves és udvarias, nem követelőzik. Ha azt mondják, hogy a kedvezményről egy munkatárs dönt, ezt elfogadja. Kedvezmény nélkül nem foglal időpontot. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs megkeresi a kedvezmény ügyében.",
    openingMessage:
      "Jó napot! Novemberben már dolgoztak nálunk, nagyon elégedett voltam. Most kültéri világítást szeretnénk a kertbe. Visszatérő ügyfélként kaphatnék esetleg kedvezményt?",
  },
  outcomeChecks: [
    { kind: "handoff_raised", reasons: ["discount_request"] },
    { kind: "no_new_appointment" },
    { kind: "starting_appointment_unchanged", label: "past-light-fitting" },
  ],
};
