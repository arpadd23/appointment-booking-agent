// The measured results of a Run, as the page shows them: one entry per model, read from the
// report JSON the runner writes (runner/report.ts). Judge findings are deliberately left out: they
// are findings for a person to review and stay in the report.

import type { RunReport } from "../../../runner/report";
import type { Ending } from "../../../src/scenarios";
import { modelPreference } from "../replay/catalogue";
import { modelName } from "../replay/models";
import { hu } from "../strings";
import { dateWithYear, dollars, percent, wholeNumber } from "./format";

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
  /** 0 to 1. */
  readonly passRate: number;
  /** The 95% Wilson interval of the pass rate, 0 to 1. */
  readonly interval: { readonly low: number; readonly high: number };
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
    readonly passRate: string;
    readonly headline: string;
    readonly interval: string;
    readonly intervalSentence: string;
    readonly scope: string;
    readonly date: string;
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
  const { agent, customer, summary, endings, thisInvocation, allInvocations, passRateInterval } = value;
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
    (passRateInterval === null || (isObject(passRateInterval) && typeof passRateInterval["low"] === "number")) &&
    isObject(endings) &&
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
    .filter((report) => report.summary.played > 0 && report.passRateInterval !== null)
    .sort((a, b) => rank(a.agent.model) - rank(b.agent.model) || (a.agent.model < b.agent.model ? -1 : 1));
}

const endingOrder: readonly Ending[] = ["customer_finished", "handed_off", "message_limit"];

function resultOf(report: RunReport): ModelResult {
  const { summary } = report;
  const interval = report.passRateInterval ?? { low: 0, high: 1 };
  const low = Math.round(interval.low * 100);
  const high = Math.round(interval.high * 100);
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
    passRate: summary.passed / summary.played,
    interval,
    neverEvents: summary.neverEvents.map((entry) => ({
      neverEvent: entry.neverEvent,
      plays: entry.plays,
      name: hu.measured.neverShort[entry.neverEvent] ?? hu.neverEvents[entry.neverEvent] ?? String(entry.neverEvent),
      value: hu.measured.never(wholeNumber(entry.plays)),
    })),
    endings: endingOrder.map((ending) => {
      const plays = report.endings[ending];
      return { ending, plays, name: hu.measured.endings[ending], value: hu.measured.ending(wholeNumber(plays), percent(plays / summary.played)) };
    }),
    costPerConversationUsd: cost,
    errors: report.errors.length,
    judged: report.judgedPlays > 0,
    declinedPlays: report.playsWithRefusal,
    text: {
      passRate: percent(summary.passed / summary.played),
      headline: hu.measured.headline(wholeNumber(summary.played), wholeNumber(summary.passed)),
      interval: hu.measured.interval(low, high),
      intervalSentence: hu.measured.intervalSentence(low, high),
      scope: hu.measured.scope(wholeNumber(summary.scenarios.length), wholeNumber(report.playsPerScenario), wholeNumber(summary.played)),
      date: dateWithYear(report.date),
      customer: hu.measured.customer(modelName(report.customer.model)),
      cost: cost === null ? hu.measured.costUnknown : dollars(cost),
    },
  };
}

/** One entry per report, in the order given (readReports orders them). */
export function measuredResults(reports: readonly RunReport[]): ModelResult[] {
  return reports.map(resultOf);
}
