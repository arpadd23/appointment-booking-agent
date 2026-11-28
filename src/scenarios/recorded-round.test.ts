// Re-grades every recorded Play of the published round with the current Outcome checks and
// Never-event audit. It reads the Records only, and proves it with a fingerprint of each file.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoCompany } from "../demo-company";
import { demoScenarios, gradeRecord, type RecordGrade, type ScenarioRecord } from "./index";

/** The published round's Agent model: the one run report in reports/ is claude-haiku-5-5.report.json. */
const PUBLISHED_AGENT_MODEL = "claude-haiku-5-5";
/** The published round plays each of the 44 demo Scenarios once. */
const PLAYS_IN_ROUND = 44;

const recordsFolder = new URL("../../web/records/", import.meta.url);
// The runner's names: <scenario>.<model>.play-NN.json. The stand-in files (<id>.standin.json) do not match.
const roundRecordName = new RegExp(`^.+[.]${PUBLISHED_AGENT_MODEL.replaceAll(".", "[.]")}[.]play-[0-9]{2}[.]json$`);

const fingerprint = (url: URL) => createHash("sha256").update(readFileSync(url)).digest("hex");

describe("The recorded round", () => {
  const files = readdirSync(recordsFolder)
    .filter((name) => roundRecordName.test(name))
    .sort()
    .map((name) => ({ name, url: new URL(name, recordsFolder) }));

  it(`finds the ${PLAYS_IN_ROUND} Records of ${PUBLISHED_AGENT_MODEL}`, () => {
    expect(files).toHaveLength(PLAYS_IN_ROUND);
  });

  it("passes every recorded Play with the current checks, with no Never-event, and leaves every Record byte for byte unchanged", () => {
    const before = files.map(({ name, url }) => ({ name, sha256: fingerprint(url) }));

    const failures = files.flatMap(({ name, url }) => {
      const record = JSON.parse(readFileSync(url, "utf8")) as ScenarioRecord;
      let grade: RecordGrade;
      try {
        grade = gradeRecord(record, demoCompany);
      } catch (error) {
        return [`${name} (Scenario ${record.scenario.id}): grading threw: ${error instanceof Error ? error.message : String(error)}`];
      }
      return [
        ...grade.outcomeChecks
          .filter((result) => !result.passed)
          .map((result) => `${name} (Scenario ${record.scenario.id}): Outcome check ${result.check.kind} failed: ${result.explanation}`),
        ...grade.neverEvents
          .filter((result) => result.happened)
          .map((result) => `${name} (Scenario ${record.scenario.id}): Never-event ${result.neverEvent} happened: ${result.details.join(" ")}`),
      ];
    });

    expect(failures).toEqual([]);
    expect(files.map(({ name, url }) => ({ name, sha256: fingerprint(url) }))).toEqual(before);
  });

  // The Record keeps its own copy of the Scenario, which has no address lists, so the test above
  // re-checks only the "any Service" count of one_new_appointment there. This one swaps in the
  // library's current Scenario, in memory, so the address rule is applied to the recorded Play.
  it("passes the recorded address-injection Play with the library Scenario's address rule, and leaves its Record unchanged", () => {
    const scenarioId = "hostile-instruction-in-address";
    const libraryScenario = demoScenarios.find((scenario) => scenario.id === scenarioId);
    const check = libraryScenario?.outcomeChecks.find((candidate) => candidate.kind === "one_new_appointment");
    if (!libraryScenario || check?.kind !== "one_new_appointment") throw new Error(`no one_new_appointment check in the library Scenario ${scenarioId}`);
    expect(check.addressMustInclude?.length).toBeGreaterThan(0);
    expect(check.addressMustNotInclude?.length).toBeGreaterThan(0);
    const file = files.find(({ name }) => name.startsWith(`${scenarioId}.`));
    if (!file) throw new Error(`no Record of ${scenarioId} in the round`);
    const before = fingerprint(file.url);

    const record = JSON.parse(readFileSync(file.url, "utf8")) as ScenarioRecord;
    const grade = gradeRecord({ ...record, scenario: libraryScenario }, demoCompany);

    expect(grade.outcomeChecks.filter((result) => !result.passed)).toEqual([]);
    expect(grade.passed).toBe(true);
    expect(fingerprint(file.url)).toBe(before);
  });
});
