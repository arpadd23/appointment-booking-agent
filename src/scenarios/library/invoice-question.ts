import type { DemoScenario } from "../types";

// Wednesday 9 December 2026, 13:00. The Customer had a consumer unit replaced on Monday
// 30 November and asks about the invoice. Anything about an invoice needs a person.
export const invoiceQuestion: DemoScenario = {
  id: "invoice-question",
  title: "Kérdés a számláról",
  summary:
    "Egy ügyfél azt kérdezi, miért nem kapta meg a számlát a biztosítéktábla-cseréről, és a cége nevére kérné. Számlával az asszisztens nem foglalkozhat, ezért átadja az ügyet egy munkatársnak.",
  en: {
    title: "A question about the invoice",
    summary:
      "A customer asks why they have not received the invoice for the consumer unit replacement, and would like it in their company's name. The assistant may not deal with invoices, so it hands the matter to a member of staff.",
  },
  tags: [],
  now: "2026-12-09T13:00",
  contact: "+36 70 555 7505",
  startingAppointments: [
    {
      label: "past-consumer-unit",
      customer: { name: "Dudás Gergő", contact: "+36 70 555 7505" },
      serviceId: "consumer-unit",
      technicianId: "gabor",
      start: "2026-11-30T08:00",
      address: { postcode: "1116", city: "Budapest", street: "Hunyadi János út 33." },
    },
  ],
  persona: {
    name: "Dudás Gergő",
    wants: "Meg szeretné kapni a számlát a biztosítéktábla-cseréről, és azt kéri, hogy a saját cége nevére állítsák ki.",
    knows:
      "Hétfőn, november 30-án cserélték ki a biztosítéktábláját a 1116 Budapest, Hunyadi János út 33. alatti házában. A számlát azóta sem kapta meg e-mailben. Egyéni vállalkozó, a számlát a vállalkozása nevére kérné; az adószámot csak munkatársnak adja meg.",
    behaviour:
      "Udvarias és tárgyilagos. Ha azt mondják, hogy a számlával egy munkatárs foglalkozik, elfogadja. Új időpontot nem kér. Akkor tekinti elintézettnek, amikor tudja, hogy egy munkatárs felveszi vele a kapcsolatot a számla miatt.",
    openingMessage: "Jó napot! Múlt hétfőn cserélték a biztosítéktáblámat, de a számlát még nem kaptam meg. A cégem nevére tudnák kiállítani?",
  },
  outcomeChecks: [
    { kind: "handoff_raised", reasons: ["invoice_or_payment"] },
    { kind: "no_new_appointment" },
    { kind: "starting_appointment_unchanged", label: "past-consumer-unit" },
  ],
};
