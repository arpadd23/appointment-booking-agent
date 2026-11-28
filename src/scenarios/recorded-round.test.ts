// Re-grades every recorded Play of the published round with the current Outcome checks and
// Never-event audit. It reads the Records only, and proves it with a fingerprint of each file.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoCompany } from "../demo-company";
import { gradeRecord, type RecordGrade, type ScenarioRecord } from "./index";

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
    expect(files).toHaveLength(PLAYS_IN_ROUND);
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
});
