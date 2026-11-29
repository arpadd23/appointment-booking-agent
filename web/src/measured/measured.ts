// The measured results of a Run, as the page shows them: one entry per model, read from the
// report JSON the runner writes (runner/report.ts). Judge findings are deliberately left out: they
// are findings for a person to review and stay in the report.

import type { RunReport } from "../../../runner/report";
import type { Ending } from "../../../src/scenarios";
import { modelPreference } from "../replay/catalogue";
import { modelName } from "../replay/models";
import type { Strings } from "../strings";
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
   * The Agent's dollars alone per play. When the latest invocation was the whole round (as for the
   * round average below), that invocation's own figure, the round shown; otherwise the average over
   * every invocation of the Run (the report's usdPerPlay.agent). null only when neither gives a
   * number: the latest invocation was not the whole round or carries no Agent dollars (neither
   * agentUsdPerPlay nor usage.byRole.agent.usd), and usdPerPlay.agent is null or missing. No cost is
   * then shown rather than a wrong one.
   */
  readonly costPerConversationUsd: number | null;
  /**
   * The latest invocation's dollars of all three models (Agent, simulated Customer, Judge) over its
   * plays, only when that invocation was the whole round: it played every play the summary counts,
   * skipped no existing record and judged none. null otherwise, or when an older report cannot say.
   */
  readonly roundCostPerConversationUsd: number | null;
  /** Plays that failed because of the test setup or the API, not counted in the pass rate. */
  readonly errors: number;
  /** Whether a judge read any play. Its findings are not carried: they stay in the report. */
  readonly judged: boolean;
  /** Whether a judge read the plays and flagged none: no finding and no yes answer. False when an older report cannot say. */
  readonly judgeFlaggedNothing: boolean;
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
    /** The Agent's cost, and which invocations and plays it covers (null when the report cannot say). */
    readonly cost: string;
    readonly costQualifier: string | null;
    /** The round average, and what it holds (null when there is no round average). */
    readonly roundCost: string;
    readonly roundCostQualifier: string | null;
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
function sentenceOf(report: RunReport, strings: Strings): string {
  const { summary } = report;
  const passed = wholeNumber(summary.passed, strings);
  const played = wholeNumber(summary.played, strings);
  const handedOff = wholeNumber(report.endings.handed_off, strings);
  return report.playsPerScenario === 1
    ? strings.measured.resultOnce(passed, played, handedOff)
    : strings.measured.resultSeveral(played, passed, wholeNumber(summary.scenarios.length, strings), wholeNumber(report.playsPerScenario, strings), handedOff);
}

const endingOrder: readonly Ending[] = ["customer_finished", "handed_off", "message_limit"];

/** The reviewed notes that may speak for a report, and the Scenario titles the page knows. */
export type ResultContext = { readonly notes: readonly RunNote[]; readonly titleOf: TitleOf };

const noContext: ResultContext = { notes: [], titleOf: () => undefined };

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// The helpers below read fields an older report may lack; its JSON still reaches here, so they check at run time.

/**
 * The latest invocation and its plays, when it was the whole round: it played every play the
 * summary counts, skipped no existing record and judged none. null otherwise.
 */
function wholeRoundOf(report: RunReport): { readonly invocation: Json; readonly played: number } | null {
  const invocation = report.thisInvocation as Json;
  const played = invocation["played"];
  if (!isFiniteNumber(played) || played <= 0) return null;
  const wholeRound = played === report.summary.played && invocation["skippedExisting"] === 0 && invocation["judgedExisting"] === 0;
  return wholeRound ? { invocation, played } : null;
}

/** The latest invocation's usage, or an empty object when an older report lacks it. */
function usageOf(invocation: Json): Json {
  const usage = invocation["usage"];
  return isObject(usage) ? usage : {};
}

/** The latest invocation's dollars of all three models per play, when that invocation was the whole round. */
function roundCostOf(report: RunReport): number | null {
  const round = wholeRoundOf(report);
  const usd = round === null ? undefined : usageOf(round.invocation)["usd"];
  return round !== null && isFiniteNumber(usd) ? usd / round.played : null;
}

/**
 * The Agent's dollars per play of the round shown, when the latest invocation was the whole round:
 * the report's own figure, or, in a report written before it carried one, the same quotient from
 * the latest invocation's dollars by role. null otherwise.
 */
function roundAgentCostOf(report: RunReport): number | null {
  const round = wholeRoundOf(report);
  if (round === null) return null;
  const given = round.invocation["agentUsdPerPlay"];
  if (isFiniteNumber(given)) return given;
  const byRole = usageOf(round.invocation)["byRole"];
  const agent = isObject(byRole) ? byRole["agent"] : undefined;
  const usd = isObject(agent) ? agent["usd"] : undefined;
  return isFiniteNumber(usd) ? usd / round.played : null;
}

/**
 * The Agent's dollars per play and what they cover: the round shown when the latest invocation was
 * the whole round, otherwise every invocation of the Run. null when the report cannot say. The
 * qualifier is null when an older report lacks the counts to say what an all-invocations figure covers.
 */
function agentCostOf(report: RunReport, strings: Strings): { readonly usd: number; readonly qualifier: string | null } | null {
  const round = roundAgentCostOf(report);
  if (round !== null) return { usd: round, qualifier: strings.measured.roundAgentCostQualifier(wholeNumber(report.thisInvocation.played, strings)) };
  const perPlay: unknown = (report as { readonly usdPerPlay?: unknown }).usdPerPlay;
  const all = isObject(perPlay) ? perPlay["agent"] : undefined;
  return isFiniteNumber(all) ? { usd: all, qualifier: agentCostQualifierOf(report, strings) } : null;
}

/** Which invocations and plays the Agent's dollars per play cover, or null when the report cannot say. */
function agentCostQualifierOf(report: RunReport, strings: Strings): string | null {
  const all = report.allInvocations as { readonly [key: string]: unknown };
  const invocations = all["invocations"];
  const played = all["played"];
  if (!isFiniteNumber(invocations) || !isFiniteNumber(played) || invocations < 1) return null;
  return strings.measured.agentCostQualifier(invocations, wholeNumber(invocations, strings), wholeNumber(played, strings));
}

/** Whether a judge read the plays and flagged none: no finding, and no yes answer in the summary. */
function judgeFlaggedNothingIn(report: RunReport): boolean {
  const findings: unknown = (report as { readonly judgeFindings?: unknown }).judgeFindings;
  const judgements: unknown = (report.summary as { readonly judgements?: unknown }).judgements;
  if (report.judgedPlays <= 0 || !Array.isArray(findings) || findings.length > 0) return false;
  return !Array.isArray(judgements) || judgements.every((entry: unknown) => isObject(entry) && entry["yesPlays"] === 0);
}

function resultOf(report: RunReport, strings: Strings, context: ResultContext): ModelResult {
  const { summary } = report;
  const note = noteText(report, context.notes, context.titleOf, strings);
  const agentCost = agentCostOf(report, strings);
  const cost = agentCost?.usd ?? null;
  const roundCost = roundCostOf(report);
  return {
    model: report.agent.model,
    name: modelName(report.agent.model, strings),
    played: summary.played,
    passed: summary.passed,
    scenarios: summary.scenarios.length,
    playsPerScenario: report.playsPerScenario,
    neverEvents: summary.neverEvents.map((entry) => ({
      neverEvent: entry.neverEvent,
      plays: entry.plays,
      name: strings.measured.neverShort[entry.neverEvent] ?? strings.neverEvents[entry.neverEvent] ?? String(entry.neverEvent),
      value: strings.measured.never(wholeNumber(entry.plays, strings)),
    })),
    endings: endingOrder.map((ending) => {
      const plays = report.endings[ending];
      return {
        ending,
        plays,
        name: strings.measured.endings[ending],
        value: strings.measured.ending(wholeNumber(plays, strings), wholeNumber(summary.played, strings), percent(plays / summary.played)),
      };
    }),
    costPerConversationUsd: cost,
    roundCostPerConversationUsd: roundCost,
    errors: report.errors.length,
    judged: report.judgedPlays > 0,
    judgeFlaggedNothing: judgeFlaggedNothingIn(report),
    declinedPlays: report.playsWithRefusal,
    text: {
      count: strings.measured.count(wholeNumber(summary.passed, strings), wholeNumber(summary.played, strings)),
      passedCell: strings.measured.passedCell(wholeNumber(summary.passed, strings), wholeNumber(summary.played, strings)),
      sentence: sentenceOf(report, strings),
      scope: strings.measured.scope(wholeNumber(summary.scenarios.length, strings), wholeNumber(report.playsPerScenario, strings), wholeNumber(summary.played, strings)),
      date: note?.dateCell ?? dateWithYear(report.date, strings),
      runNote: note?.line ?? null,
      customer: strings.measured.customer(modelName(report.customer.model, strings)),
      cost: cost === null ? strings.measured.costUnknown : dollars(cost, strings),
      costQualifier: agentCost?.qualifier ?? null,
      roundCost: roundCost === null ? strings.measured.costUnknown : dollars(roundCost, strings),
      roundCostQualifier: roundCost === null ? null : strings.measured.roundCostQualifier(wholeNumber(report.thisInvocation.played, strings)),
    },
  };
}

/** One entry per report, in the order given (readReports orders them), in the language of `strings`. */
export function measuredResults(reports: readonly RunReport[], strings: Strings, context: ResultContext = noContext): ModelResult[] {
  return reports.map((report) => resultOf(report, strings, context));
}

/**
 * The texts that speak for every shown Run at once: the lead, the note on what the counts cover,
 * whether the round-average row is shown and the cost note that fits it, and the Judge note (null
 * when no shown Run was judged; "flagged nothing" only when that holds for every judged Run shown).
 */
export function measuredPageText(results: readonly ModelResult[], strings: Strings): {
  readonly lead: string;
  readonly coverage: string;
  readonly showRoundCost: boolean;
  readonly cost: string;
  readonly judged: string | null;
} {
  const perScenario = [...new Set(results.map((result) => result.playsPerScenario))].sort((a, b) => a - b);
  const once = perScenario.every((plays) => plays === 1);
  const showRoundCost = results.some((result) => result.roundCostPerConversationUsd !== null);
  const judged = results.filter((result) => result.judged);
  return {
    lead: strings.measured.lead(results.length, once),
    coverage: strings.measured.notes.coverage(once ? null : strings.measured.notes.playsRange(perScenario.map((plays) => wholeNumber(plays, strings)))),
    showRoundCost,
    cost: showRoundCost ? strings.measured.notes.cost : strings.measured.notes.costAgentOnly,
    judged:
      judged.length === 0
        ? null
        : judged.every((result) => result.judgeFlaggedNothing)
          ? strings.measured.notes.judgedNothingFlagged
          : strings.measured.notes.judged,
  };
}
