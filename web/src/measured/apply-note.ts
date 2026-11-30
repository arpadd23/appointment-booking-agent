// Whether a reviewed Run note (run-notes.ts) speaks for a report, and what it says. Fail-closed:
// a note is shown only for the exact report state it names, so a later Run or an artificial
// review build never shows a stale note.

import type { RunReport } from "../../../runner/report";
import type { Strings } from "../strings";
import { dateWithYear, wholeNumber } from "./format";
import type { RunNote } from "./run-notes";

export type NoteText = {
  /** The line under the model's result sentence. */
  readonly line: string;
  /** The table's date cell. */
  readonly dateCell: string;
};

/** The Scenario's title as the page knows it, or undefined for an unknown id. */
export type TitleOf = (scenarioId: string) => string | undefined;

/** The titles of the Scenarios the page lists, by id (the first title seen for an id). */
export function titleLookup(entries: readonly { readonly scenarioId: string; readonly title: string }[]): TitleOf {
  const titles = new Map<string, string>();
  for (const entry of entries) if (!titles.has(entry.scenarioId)) titles.set(entry.scenarioId, entry.title);
  return (scenarioId) => titles.get(scenarioId);
}

/** The note names exactly this report's state, and its plays add up to the report's. */
function describes(note: RunNote, report: RunReport): boolean {
  const { appliesTo, earlier, remeasured } = note;
  return (
    report.date === appliesTo.reportDate &&
    report.allInvocations.invocations === appliesTo.invocations &&
    report.summary.played === appliesTo.played &&
    earlier.plays + remeasured.scenarioIds.length === report.summary.played
  );
}

/** What the note for this report's model says, or null when there is none or it does not apply. */
export function noteText(report: RunReport, notes: readonly RunNote[], titleOf: TitleOf, strings: Strings): NoteText | null {
  const note = notes.find((candidate) => candidate.model === report.agent.model);
  if (!note || !describes(note, report)) return null;
  const titles = note.remeasured.scenarioIds.map(titleOf);
  if (titles.some((title) => title === undefined)) return null;
  const earlierDate = dateWithYear(note.earlier.date, strings);
  const remeasuredDate = dateWithYear(note.remeasured.date, strings);
  const remeasured = wholeNumber(note.remeasured.scenarioIds.length, strings);
  return {
    line: strings.measured.runNote.line({
      played: report.summary.played,
      playedText: wholeNumber(report.summary.played, strings),
      earlierPlays: wholeNumber(note.earlier.plays, strings),
      earlierDate,
      remeasured,
      remeasuredDate,
      titles: titles.filter((title) => title !== undefined),
    }),
    dateCell: strings.measured.runNote.dateCell(earlierDate, remeasured, remeasuredDate),
  };
}
