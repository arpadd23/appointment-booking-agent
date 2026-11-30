// The reviewed Run notes against the committed data. The day a Run is played again and its
// report changes, this fails until the note in run-notes.ts is updated or removed. With no note
// in force it still runs: it checks that the committed page shows no note at all, and that a
// note which does not match the committed report would be caught.

import { describe, expect, it } from "vitest";
import { shippedRecords } from "../replay/test-support";
import { measuredResults, readReports, runNotes, titleLookup, type RunNote } from "./index";
import { committedReports } from "./test-support";
import { hu } from "../strings";

describe("The committed Run notes", () => {
  const reports = readReports(committedReports());
  const titleOf = titleLookup(shippedRecords().map((record) => ({ scenarioId: record.scenario.id, title: record.scenario.title })));

  /** The models whose committed report shows a note under its result, given these notes. */
  const modelsShowingANote = (notes: readonly RunNote[]) =>
    measuredResults(reports, hu, { notes, titleOf })
      .filter((result) => result.text.runNote !== null)
      .map((result) => result.model);

  it("are read next to at least one committed report", () => {
    expect(reports.length).toBeGreaterThan(0);
  });

  it("each still describe their committed report, so the page shows exactly the listed notes", () => {
    const listed = runNotes.map((note) => note.model);

    expect(
      modelsShowingANote(runNotes),
      "a note in run-notes.ts no longer applies to its reports/<model>.report.json (or has no report): update or remove it",
    ).toEqual(listed);
  });

  it("would catch a stale note: the note of the mixed Run of 2026-11-24/25 no longer applies to today's report", () => {
    const stale: RunNote = {
      model: "claude-haiku-5-5",
      appliesTo: { reportDate: "2026-11-25", invocations: 2, played: 44 },
      earlier: { date: "2026-11-24", plays: 43 },
      remeasured: { date: "2026-11-25", scenarioIds: ["service-not-offered"] },
    };

    expect(modelsShowingANote([stale])).toEqual([]);
  });
});
