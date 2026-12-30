// The result on the page's first screen, over the committed report and the shipped records: the
// sentences the Owner approved on 2026-12-29, with the numbers of the report.

import { describe, expect, it } from "vitest";
import { isStandIn } from "../replay";
import { shippedRecords } from "../replay/test-support";
import { en, hu, type Strings } from "../strings";
import { firstScreenResult, measuredResults, readReports, type ModelResult } from "./index";
import { committedReports } from "./test-support";

const shown = (strings: Strings) => measuredResults(readReports(committedReports()), strings);
const onlyShown = (): ModelResult => {
  const [result, ...others] = shown(en);
  if (!result || others.length > 0) throw new Error("expected exactly one committed report");
  return result;
};

describe("The result on the first screen", () => {
  it("says how many scenarios ended as expected and how many were handed to a person", () => {
    expect(firstScreenResult(shown(en), en, { reviewBuild: false })).toEqual({
      outcome: "44 of 44 test scenarios ended with the expected outcome.",
      handedOff: "In 16 of them the assistant handed the case to a person, for example in emergencies, complaints and discount requests.",
      handedOffShort: "In 16 the assistant handed over to a person.",
    });
    expect(firstScreenResult(shown(hu), hu, { reviewBuild: false })).toEqual({
      outcome: "44 teszthelyzetből 44 az elvárt eredménnyel zárult.",
      handedOff: "Ezek közül 16-ban az asszisztens munkatársnak adta át az ügyet, például vészhelyzetnél, panasznál vagy kedvezménykérésnél.",
      handedOffShort: "16-ban az asszisztens munkatársnak adta át az ügyet.",
    });
  });

  it("names only reasons for a handoff that the recordings contain", () => {
    const real = shippedRecords().filter((record) => !isStandIn(record));
    const reasons = new Set(real.flatMap((record) => record.handoffs.map((handoff) => handoff.reason)));
    expect([...reasons]).toEqual(expect.arrayContaining(["emergency", "complaint", "discount_request"]));
  });

  it("says nothing without a report, and nothing in a review build", () => {
    expect(firstScreenResult([], en, { reviewBuild: false })).toBeNull();
    expect(firstScreenResult(shown(en), en, { reviewBuild: true })).toBeNull();
  });

  it("says nothing for several models, or when a scenario was played more than once or not at all", () => {
    const result = onlyShown();
    expect(firstScreenResult([result, result], en, { reviewBuild: false })).toBeNull();
    expect(firstScreenResult([{ ...result, playsPerScenario: 3, played: 132 }], en, { reviewBuild: false })).toBeNull();
    expect(firstScreenResult([{ ...result, played: 43, passed: 43 }], en, { reviewBuild: false })).toBeNull();
  });

  it("still gives the count when a scenario did not end as expected, without counting handoffs among the good ones", () => {
    expect(firstScreenResult([{ ...onlyShown(), passed: 43 }], en, { reviewBuild: false })).toEqual({
      outcome: "43 of 44 test scenarios ended with the expected outcome.",
      handedOff: null,
      handedOffShort: null,
    });
  });

  it("says in the phone's few words too that the company and the cases are invented", () => {
    expect(en.page.result.meaningShort).toBe("Fictional company, pre-written cases, no real customers.");
    expect(hu.page.result.meaningShort).toBe("Kitalált cég, előre megírt esetek, nem valódi ügyfélforgalom.");
  });

  it("gives the Hungarian number the ending it is read with", () => {
    const withHandoffs = (plays: number) => {
      const result = onlyShown();
      const endings = result.endings.map((row) => (row.ending === "handed_off" ? { ...row, plays } : row));
      return firstScreenResult([{ ...result, endings }], hu, { reviewBuild: false })?.handedOff ?? "";
    };
    expect([1, 3, 10, 15, 16, 20, 30, 40, 100].map((plays) => /közül (\S+)/.exec(withHandoffs(plays))?.[1])).toEqual([
      "1-ben",
      "3-ban",
      "10-ben",
      "15-ben",
      "16-ban",
      "20-ban",
      "30-ban",
      "40-ben",
      "100-ban",
    ]);
  });
});
