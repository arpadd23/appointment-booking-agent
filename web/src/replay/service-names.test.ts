import { describe, expect, it } from "vitest";
import { demoCompany } from "../../../src/demo-company";
import { en, hu } from "../strings";
import { inSentence } from "./format";
import { recordedServiceName, serviceName } from "./service-names";
import { shippedRecords } from "./test-support";

const { services } = demoCompany;

describe("Naming a Service in the page's language", () => {
  it("shows the company's own names in Hungarian and the page's names in English", () => {
    expect(serviceName(services, "light-fitting", hu)).toBe("Lámpatest cseréje");
    expect(serviceName(services, "light-fitting", en)).toBe("Light fitting replacement");
  });

  it("lower-cases a name inside a sentence, but not an abbreviation", () => {
    expect(inSentence(serviceName(services, "extra-socket", hu))).toBe("új konnektor beszerelése");
    expect(inSentence(serviceName(services, "extra-socket", en))).toBe("new socket installation");
    expect(inSentence(serviceName(services, "rcd-installation", en))).toBe("RCD installation");
    expect(inSentence(serviceName(services, "ev-charger", en))).toBe("EV charger installation");
  });

  it("finds the English name of a Service that a Tool's output names only in Hungarian", () => {
    expect(recordedServiceName(services, "Hibakeresés", en)).toBe("Fault finding");
    expect(recordedServiceName(services, "Hibakeresés", hu)).toBe("Hibakeresés");
  });

  it("quotes the id of a Service the company does not have", () => {
    expect(serviceName(services, "floor-heating", en)).toBe("‘floor-heating’");
    expect(serviceName(services, "floor-heating", hu)).toBe("„floor-heating”");
  });

  it("has an English name for every Service of the demo company and of every shipped record", () => {
    const ids = new Set([demoCompany, ...shippedRecords().map((record) => record.company)].flatMap((company) => company.services.map(({ id }) => id)));

    expect([...ids].filter((id) => en.services[id] === undefined)).toEqual([]);
  });
});
