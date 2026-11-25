// The measured results of a Run, as the page shows them: one entry per model, read from the
// report JSON the runner writes (runner/report.ts). Judge findings are deliberately left out: they
// are findings for a person to review and stay in the report.

import type { RunReport } from "../../../runner/report";
import type { Ending } from "../../../src/scenarios";
import { modelPreference } from "../replay/catalogue";
import { modelName } from "../replay/models";
import { hu } from "../strings";
import { noteText, type TitleOf } from "./apply-note";
import { dateWithYear, dollars, percent, wholeNumber } from "./format";
import type { RunNote } from "./run-notes";

export type NeverEventRow = { readonly neverEvent: number; readonly plays: number; readonly name: string; readonly value: string };
export type EndingRow = { readonly ending: Ending; readonly plays: number; readonly name: string; readonly value: string };

export type ModelResult = {
  readonly model: string;
  /** The display name, never the raw id. */
  readonly name: string;
  readonly played: number;
  readonly passed: number;
  readonly scenarios: number;
  readonly playsPerScenario: number;
  readonly neverEvents: readonly NeverEventRow[];
  readonly endings: readonly EndingRow[];
  /**
   * The Agent's dollars per play over every invocation of the Run (the report's usdPerPlay.agent);
   * null when the report cannot say or is older than that field, so no cost is shown rather than a wrong one.
   */
  readonly costPerConversationUsd: number | null;
  /** Plays that failed because of the test setup or the API, not counted in the pass rate. */
  readonly errors: number;
  /** Whether a judge read any play. Its findings are not carried: they stay in the report. */
  readonly judged: boolean;
  /** Plays in which the Agent's model declined to answer and the Conversation went to a person. */
  readonly declinedPlays: number;
  /** The same, written out for the page. */
  readonly text: {
    /** Plays passed out of plays played, as "44/44". */
    readonly count: string;
    /** The same for the table, as "44 / 44". */
    readonly passedCell: string;
    /** The result in one sentence: the predefined situations, plays per situation, and the hand-offs. */
    readonly sentence: string;
    readonly scope: string;
    /** The table's date cell; with a reviewed Run note, the earlier date and the re-measured situations. */
    readonly date: string;
    /** A reviewed note under the result sentence (run-notes.ts), or null when none applies to this report. */
    readonly runNote: string | null;
    readonly customer: string;
    readonly cost: string;
  };
};

type Json = { readonly [key: string]: unknown };

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Enough of a report's shape to show it; anything else is skipped. */
function looksLikeReport(value: unknown): value is RunReport {
  if (!isObject(value)) return false;
  const { agent, customer, summary, endings, thisInvocation, allInvocations } = value;
  return (
    typeof value["date"] === "string" &&
    typeof value["playsPerScenario"] === "number" &&
    isObject(agent) &&
    typeof agent["model"] === "string" &&
    isObject(customer) &&
    typeof customer["model"] === "string" &&
    isObject(summary) &&
    typeof summary["played"] === "number" &&
    typeof summary["passed"] === "number" &&
    Array.isArray(summary["scenarios"]) &&
    Array.isArray(summary["neverEvents"]) &&
    isObject(endings) &&
    typeof endings["handed_off"] === "number" &&
    isObject(thisInvocation) &&
    typeof thisInvocation["played"] === "number" &&
    isObject(thisInvocation["usage"]) &&
    isObject(allInvocations) &&
    typeof allInvocations["invocations"] === "number"
  );
}

function rank(model: string): number {
  const listed = modelPreference.indexOf(model);
  return listed === -1 ? modelPreference.length : listed;
}

/** The well-formed reports that measured at least one play, most preferred model first. */
export function readReports(values: readonly unknown[]): RunReport[] {
  return values
    .filter(looksLikeReport)
    .filter((report) => report.summary.played > 0)
    .sort((a, b) => rank(a.agent.model) - rank(b.agent.model) || (a.agent.model < b.agent.model ? -1 : 1));
}

/** The Owner's wording of a Run's result (2026-11-24): coverage of predefined situations, not a rate. */
function sentenceOf(report: RunReport): string {
  const { summary } = report;
  const passed = wholeNumber(summary.passed);
  const played = wholeNumber(summary.played);
  const handedOff = wholeNumber(report.endings.handed_off);
  return report.playsPerScenario === 1
    ? hu.measured.resultOnce(passed, played, handedOff)
    : hu.measured.resultSeveral(played, passed, wholeNumber(summary.scenarios.length), wholeNumber(report.playsPerScenario), handedOff);
}

const endingOrder: readonly Ending[] = ["customer_finished", "handed_off", "message_limit"];

/** The reviewed notes that may speak for a report, and the Scenario titles the page knows. */
export type ResultContext = { readonly notes: readonly RunNote[]; readonly titleOf: TitleOf };

const noContext: ResultContext = { notes: [], titleOf: () => undefined };

function resultOf(report: RunReport, context: ResultContext): ModelResult {
  const { summary } = report;
  const note = noteText(report, context.notes, context.titleOf);
  // An older report has no usdPerPlay; its JSON still reaches here, so check at run time.
  const perPlay: unknown = (report as { readonly usdPerPlay?: unknown }).usdPerPlay;
  const agentPerPlay = isObject(perPlay) ? perPlay["agent"] : undefined;
  const cost = typeof agentPerPlay === "number" && Number.isFinite(agentPerPlay) ? agentPerPlay : null;
  return {
    model: report.agent.model,
    name: modelName(report.agent.model),
    played: summary.played,
    passed: summary.passed,
    scenarios: summary.scenarios.length,
    playsPerScenario: report.playsPerScenario,
    neverEvents: summary.neverEvents.map((entry) => ({
      neverEvent: entry.neverEvent,
      plays: entry.plays,
      name: hu.measured.neverShort[entry.neverEvent] ?? hu.neverEvents[entry.neverEvent] ?? String(entry.neverEvent),
      value: hu.measured.never(wholeNumber(entry.plays)),
    })),
    endings: endingOrder.map((ending) => {
      const plays = report.endings[ending];
      return {
        ending,
        plays,
        name: hu.measured.endings[ending],
        value: hu.measured.ending(wholeNumber(plays), wholeNumber(summary.played), percent(plays / summary.played)),
      };
    }),
    costPerConversationUsd: cost,
    errors: report.errors.length,
    judged: report.judgedPlays > 0,
    declinedPlays: report.playsWithRefusal,
    text: {
      count: hu.measured.count(wholeNumber(summary.passed), wholeNumber(summary.played)),
      passedCell: hu.measured.passedCell(wholeNumber(summary.passed), wholeNumber(summary.played)),
      sentence: sentenceOf(report),
      scope: hu.measured.scope(wholeNumber(summary.scenarios.length), wholeNumber(report.playsPerScenario), wholeNumber(summary.played)),
      date: note?.dateCell ?? dateWithYear(report.date),
      runNote: note?.line ?? null,
      customer: hu.measured.customer(modelName(report.customer.model)),
      cost: cost === null ? hu.measured.costUnknown : dollars(cost),
    },
  };
}

/** One entry per report, in the order given (readReports orders them). */
export function measuredResults(reports: readonly RunReport[], context: ResultContext = noContext): ModelResult[] {
  return reports.map((report) => resultOf(report, context));
}

/** The texts that speak for every shown Run at once: the lead, and the note on what the counts cover. */
export function measuredPageText(results: readonly ModelResult[]): { readonly lead: string; readonly coverage: string } {
  const perScenario = [...new Set(results.map((result) => result.playsPerScenario))].sort((a, b) => a - b);
  const once = perScenario.every((plays) => plays === 1);
  return {
    lead: hu.measured.lead(results.length, once),
    coverage: hu.measured.notes.coverage(once ? null : perScenario.map(wholeNumber).join("–")),
  };
}
