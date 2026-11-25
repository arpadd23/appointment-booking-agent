// The reviewed Run notes against the committed data. The day a Run is played again and its
// report changes, this fails until the note in run-notes.ts is updated or removed.

import { describe, expect, it } from "vitest";
import { shippedRecords } from "../replay/test-support";
import { measuredResults, readReports, runNotes, titleLookup } from "./index";
import { committedReports } from "./test-support";

describe("The committed Run notes", () => {
  const reports = readReports(committedReports());
  const titleOf = titleLookup(shippedRecords().map((record) => ({ scenarioId: record.scenario.id, title: record.scenario.title })));

  it("are read next to at least one committed report", () => {
    expect(reports.length).toBeGreaterThan(0);
  });

  it.each(runNotes.map((note) => [note.model, note] as const))("the note for %s still describes its committed report", (model, note) => {
    const report = reports.find((candidate) => candidate.agent.model === model);
    expect(report, `no committed report for ${model}`).toBeDefined();
    if (!report) return;

    const [result] = measuredResults([report], { notes: [note], titleOf });

    expect(result?.text.runNote, `the note for ${model} no longer applies to reports/${model}.report.json`).not.toBeNull();
  });
});
