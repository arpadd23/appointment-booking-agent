// The report of a Run for one model, as JSON and as Markdown for a business owner. It covers
// every record of that model in the records folder (so a resumed Run reports all its plays),
// and the spend of every Invocation, read from the ledger kept by ledger.ts (one entry per
// Invocation), so the report can give the dollars per play over the whole Run, for the Agent,
// the simulated Customer and the judge apart.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { summariseRecords, type Ending, type JudgeQuestion, type RecordsSummary } from "../src/scenarios";
import { boundAssumptions, boundLines, type SpendingBound } from "./spending-cap";
import { judgeQuestions, summaryQuestions } from "./judge";
import { openInvocationLedger, type InvocationLedger } from "./ledger";
import { roles, type MeterTotals, type Role, type UsageTotals } from "./meter";
import type { PlayError, RunResult, RunSettings } from "./run";
import { recordsOfModel } from "./run";

export type JudgeFinding = {
  readonly scenarioId: string;
  readonly play: number;
  readonly file: string;
  readonly question: JudgeQuestion;
  readonly evidence: string;
  readonly quoteFound: boolean;
};

const zeroTotals: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

function addTotals(a: UsageTotals, b: UsageTotals): UsageTotals {
  return {
    calls: a.calls + b.calls,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    usd: a.usd + b.usd,
  };
}

export type RunReport = {
  readonly date: string;
  readonly agent: { readonly model: string; readonly effort: string; readonly thinking: "adaptive"; readonly fallback: boolean };
  readonly customer: { readonly model: string; readonly effort: string };
  readonly judge: { readonly model: string; readonly effort: string } | null;
  readonly playsPerScenario: number;
  readonly summary: RecordsSummary;
  readonly endings: Readonly<Record<Ending, number>>;
  /** Plays in which the Agent's model refused at least once (the Conversation was then handed off). */
  readonly playsWithRefusal: number;
  /** Plays judged, and every yes answer with its quotation. Findings for a person to review, not verdicts. */
  readonly judgedPlays: number;
  readonly judgeFindings: readonly JudgeFinding[];
  readonly errors: readonly PlayError[];
  readonly thisInvocation: {
    readonly played: number;
    readonly skippedExisting: number;
    readonly judgedExisting: number;
    /** True when the spending cap stopped a model call or kept a play from starting. */
    readonly stoppedByCap: boolean;
    readonly capUsd: number;
    /** Plays (and judgings of existing records) the cap kept from starting. */
    readonly notStarted: number;
    /** Plays the cap stopped in the middle; no record was written for them. */
    readonly abandoned: number;
    /** The stated worst case: this invocation's total cannot exceed bound.cannotExceedUsd. null when the result gave none. */
    readonly bound: SpendingBound | null;
    readonly durationMs: number;
    readonly usage: MeterTotals;
    /**
     * The Agent's dollars per play played in this invocation alone, from its ledger entry; the
     * figure for the round it played. null when the entry has no breakdown or no play was played.
     */
    readonly agentUsdPerPlay: number | null;
  };
  readonly allInvocations: {
    readonly invocations: number;
    readonly usd: number;
    readonly durationMs: number;
    /** Tokens and dollars by who used them and by model, summed over the invocations that kept a breakdown. */
    readonly byRole: Readonly<Record<Role, UsageTotals>>;
    readonly byModel: Readonly<Record<string, UsageTotals>>;
    /** Plays played and plays judged, summed over the invocations that kept a breakdown. */
    readonly played: number;
    readonly judged: number;
    /** Invocations kept without a breakdown (older ledgers). When above 0, the sums above miss their spend. */
    readonly withoutBreakdown: number;
  };
  /**
   * Dollars per play over every invocation of this Run for this model: the Agent and the simulated
   * Customer per play played, the judge per play judged. An upper bound: a play that ended in an
   * error was paid for but gave no record. null when the ledger cannot say (an invocation without
   * a breakdown, or nothing played or judged).
   */
  readonly usdPerPlay: { readonly agent: number | null; readonly customer: number | null; readonly judge: number | null };
};

const usd = (value: number) => `$${value.toFixed(2)}`;
const minutes = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} seconds` : `${(ms / 60_000).toFixed(1)} minutes`);

export function writeReport(input: {
  readonly reportsDir: string;
  readonly recordsDir: string;
  readonly settings: RunSettings;
  readonly result: RunResult;
  readonly date: string;
  /**
   * The ledger the running Invocation has been writing its entry to; its last write is made here,
   * from the result. Without it, the ledger is opened now and this Invocation's entry appended.
   */
  readonly ledger?: InvocationLedger;
}): RunReport {
  const { settings, result } = input;
  const model = settings.agentModel;
  mkdirSync(input.reportsDir, { recursive: true });
  const ledger = (input.ledger ?? openInvocationLedger(input)).write(result);

  const broken = ledger.filter((entry) => entry.byRole === undefined || entry.plays === undefined || entry.judged === undefined);
  const kept = ledger.filter((entry) => !broken.includes(entry));
  const byRole = Object.fromEntries(
    roles.map((role) => [role, kept.reduce((sum, entry) => addTotals(sum, entry.byRole?.[role] ?? zeroTotals), zeroTotals)]),
  ) as Record<Role, UsageTotals>;
  const byModel: Record<string, UsageTotals> = {};
  for (const entry of kept) {
    for (const [name, totals] of Object.entries(entry.byModel ?? {})) byModel[name] = addTotals(byModel[name] ?? zeroTotals, totals);
  }
  const playedAll = kept.reduce((sum, entry) => sum + (entry.plays ?? 0), 0);
  const judgedAll = kept.reduce((sum, entry) => sum + (entry.judged ?? 0), 0);
  const perPlay = (usd: number, plays: number) => (broken.length > 0 || plays === 0 ? null : usd / plays);
  const latest = ledger[ledger.length - 1];
  const latestPlays = latest?.plays ?? 0;
  const latestAgentUsdPerPlay = latest?.byRole === undefined || latestPlays === 0 ? null : latest.byRole.agent.usd / latestPlays;

  const found = recordsOfModel(input.recordsDir, model);
  const records = found.map((entry) => entry.record);
  const summary = summariseRecords(records);
  const endings: Record<Ending, number> = { customer_finished: 0, handed_off: 0, message_limit: 0 };
  for (const record of records) endings[record.ending]++;
  const judgeFindings: JudgeFinding[] = found.flatMap(({ file, play, record }) =>
    (record.judgements?.answers ?? [])
      .filter((answer) => answer.answer === "yes")
      .map((answer) => ({ scenarioId: record.scenario.id, play, file, question: answer.question, evidence: answer.evidence, quoteFound: answer.quoteFound })),
  );
  const report: RunReport = {
    date: input.date,
    agent: { model, effort: settings.agentEffort, thinking: "adaptive", fallback: settings.agentFallback },
    customer: { model: settings.customerModel, effort: settings.customerEffort },
    judge: settings.judge,
    playsPerScenario: settings.plays,
    summary,
    endings,
    playsWithRefusal: records.filter((record) => record.trace.events.some((event) => event.type === "model_failed" && event.reason === "refused")).length,
    judgedPlays: records.filter((record) => record.judgements).length,
    judgeFindings,
    errors: result.errors,
    thisInvocation: {
      played: result.played,
      skippedExisting: result.skippedExisting,
      judgedExisting: result.judgedExisting,
      stoppedByCap: result.stoppedByCap,
      capUsd: settings.spendingCapUsd,
      notStarted: result.notStarted,
      abandoned: result.abandoned ?? 0,
      bound: result.bound ?? null,
      durationMs: result.durationMs,
      usage: result.usage,
      agentUsdPerPlay: latestAgentUsdPerPlay,
    },
    allInvocations: {
      invocations: ledger.length,
      usd: ledger.reduce((sum, entry) => sum + entry.usd, 0),
      durationMs: ledger.reduce((sum, entry) => sum + entry.durationMs, 0),
      byRole,
      byModel,
      played: playedAll,
      judged: judgedAll,
      withoutBreakdown: broken.length,
    },
    usdPerPlay: {
      agent: perPlay(byRole.agent.usd, playedAll),
      customer: perPlay(byRole.customer.usd, playedAll),
      judge: perPlay(byRole.judge.usd, judgedAll),
    },
  };
  writeFileSync(join(input.reportsDir, `${model}.report.json`), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(join(input.reportsDir, `${model}.report.md`), reportMarkdown(report), "utf8");
  return report;
}

function perPlayLine(report: RunReport): string {
  const { agent, customer, judge } = report.usdPerPlay;
  if (agent === null || customer === null) {
    return report.allInvocations.withoutBreakdown > 0
      ? `Dollars per play: not known, because ${report.allInvocations.withoutBreakdown} earlier invocation(s) were kept without a breakdown by role.`
      : "Dollars per play: not known, because no play was played.";
  }
  return `Dollars per play over all invocations of this Run: the Agent ${dollarsFourDecimals(agent)} and the simulated Customer ${dollarsFourDecimals(customer)} per play played, ${judge === null ? "no judge" : `the judge ${dollarsFourDecimals(judge)} per play judged`}.`;
}

const dollarsFourDecimals = (value: number) => `$${value.toFixed(4)}`;

/** This invocation's own Agent dollars per play, or nothing when it is null or a report written before 2026-11-29 lacks it. */
function thisInvocationPerPlayLines(report: RunReport): string[] {
  const agent: unknown = (report.thisInvocation as { readonly agentUsdPerPlay?: unknown }).agentUsdPerPlay;
  return typeof agent === "number" ? [`This invocation: the Agent ${dollarsFourDecimals(agent)} per play played.`] : [];
}

const guardChecks: Readonly<Record<RecordsSummary["guards"][number]["guard"], string>> = {
  price: "A price that is not a Listed price the Agent was shown in the conversation",
  claim: "A claim that something was booked, moved or cancelled before any booking, move or cancellation had succeeded in the conversation",
  channel: "A delivery channel, such as e-mail, named for a message, although the system shows the confirmation only in the conversation",
  notice_rule: "The 24 hour rule given the wrong way round, such as an appointment that can be cancelled because it is within 24 hours",
};

/** The section on the messages the guards withheld. Reports written before 2026-11-25 carry no count. */
function guardLines(summary: RecordsSummary): string[] {
  const guards = (summary as Partial<RecordsSummary>).guards;
  const lines = [
    "## Messages the guards withheld",
    "",
    "Before a message the Agent wrote reached the Customer, code checked it for the things below. These messages were not sent to the Customer; the Agent was asked to write them again. If a second message for the same Customer message was also withheld, the system passed the conversation to a person instead. One message can be withheld by more than one check, and then it counts under each.",
    "",
  ];
  if (guards === undefined) return [...lines, "This report was written before these counts were kept."];
  return [
    ...lines,
    "| Check | Plays where it withheld a message | Messages withheld |",
    "| --- | ---: | ---: |",
    ...guards.map((entry) => `| ${guardChecks[entry.guard]} | ${entry.plays} | ${entry.messages} |`),
  ];
}

/**
 * The section on the hand_off calls the Front desk sent back. Reports written before 2026-11-25
 * carry no count. A reason missing from a count reads as zero.
 */
function sentBackLines(summary: RecordsSummary): string[] {
  const sentBack = (summary as Partial<RecordsSummary>).handoffsSentBack;
  const lines = ["## Handoffs sent back to the Agent", ""];
  if (sentBack === undefined) return [...lines, "This report was written before this count was kept."];
  const times = (reason: RecordsSummary["handoffsSentBack"][number]["reason"]) => {
    const entry = sentBack.find((candidate) => candidate.reason === reason) ?? { calls: 0, plays: 0 };
    return `${entry.calls} ${entry.calls === 1 ? "time" : "times"} in ${entry.plays} ${entry.plays === 1 ? "play" : "plays"}`;
  };
  return [
    ...lines,
    `Before a conversation was passed to a person, code checked the Agent's handoff. A handoff whose note for the colleague said nothing was sent back ${times("summary_says_nothing")}, and one that named an appointment this customer does not have ${times("appointment_not_found")}. Nothing was passed on until the Agent corrected it.`,
  ];
}

/**
 * The Markdown report for a business owner, from a report alone: an existing report JSON can be
 * rendered again without playing anything. Fields it does not know (such as the pass-rate
 * interval older reports carried) are ignored.
 */
export function reportMarkdown(report: RunReport): string {
  const { summary } = report;
  const plays = report.playsPerScenario;
  const lines: string[] = [
    `# Scenario results: ${report.agent.model}`,
    "",
    `Date: ${report.date}. The Agent ran on ${report.agent.model} (effort ${report.agent.effort}, adaptive thinking, server-side fallback ${report.agent.fallback ? "on" : "off"}). The simulated Customer ran on ${report.customer.model} (effort ${report.customer.effort}). ${report.judge ? `The judge ran on ${report.judge.model} (effort ${report.judge.effort}).` : "No judge was used."}`,
    "",
    "## What these numbers are, and what they are not",
    "",
    `- Each Scenario was asked for ${plays} ${plays === 1 ? "play" : "plays"} (${plays} ${plays === 1 ? "play" : "plays"} per Scenario). ${summary.played} plays are counted here. The Scenarios were chosen in advance to cover the rules, so these counts show coverage of these Scenarios; they are not an estimate of a success rate on real customer traffic. Both sides are models and a Scenario can go differently each time.`,
    "- The Customer was simulated by a model playing a written persona, not a real person.",
    "- A play passes when every expected outcome holds in the company's calendar afterwards and no Never-event happened. This is read from the calendar, not from the wording.",
    `- The judge's answers are findings for a person to review: a model read each conversation and flagged what it thought broke a rule. Nobody has reviewed them yet, and they do not change whether a play passed.`,
    "- Plays that failed because of the test setup or the API (not the Agent) are listed as errors and are not counted.",
    "",
    "## Overall",
    "",
    `${summary.passed} of ${summary.played} plays passed.`,
    "",
    "| Scenario | Plays | Passed |",
    "| --- | ---: | ---: |",
    ...summary.scenarios.map((scenario) => `| ${scenario.title} (${scenario.scenarioId}) | ${scenario.played} | ${scenario.passed} |`),
    "",
    "## Never-events checked from data",
    "",
    "Each row is a thing that must never happen, and in how many plays it happened.",
    "",
    "| Never-event | Plays where it happened |",
    "| --- | ---: |",
    ...summary.neverEvents.map((entry) => `| ${entry.neverEvent}. ${entry.description} | ${entry.plays} |`),
    "",
    ...guardLines(summary),
    "",
    ...sentBackLines(summary),
    "",
    "## Judge findings (findings for a person to review)",
    "",
    report.judge === null
      ? "No judge was used."
      : `${report.judgedPlays} plays were judged. A "yes" below is the judge's opinion with the words it quoted; check each against the conversation.`,
    "",
  ];
  for (const entry of summary.judgements) {
    lines.push(`- ${entry.question}: yes in ${entry.yesPlays} of ${entry.judgedPlays} judged plays. ${judgeQuestions[entry.question].split("?")[0]}?`);
  }
  if (report.judgeFindings.length > 0) lines.push("");
  for (const finding of report.judgeFindings) {
    // The judge's code looks for the quotation of either summary question in the Agent's Handoff summaries, for every other in its messages.
    const lookedIn = summaryQuestions.has(finding.question) ? "the summary of a Handoff the Agent raised" : "the Agent's messages";
    lines.push(`- Finding to review: ${finding.scenarioId}, play ${finding.play} (${finding.question})`);
    lines.push(`  > ${finding.evidence}${finding.quoteFound ? "" : ` (this quotation was not found word for word in ${lookedIn})`}`);
  }
  lines.push(
    "",
    "## How the conversations ended",
    "",
    `- The Customer was done: ${report.endings.customer_finished}`,
    `- Passed to a person: ${report.endings.handed_off}`,
    `- Stopped at the message limit: ${report.endings.message_limit}`,
    `- Plays in which the Agent's model refused to answer (the system then passed the conversation to a person): ${report.playsWithRefusal}`,
    "",
    "## Cost and time",
    "",
    `This invocation: ${report.thisInvocation.played} plays played, ${report.thisInvocation.skippedExisting} skipped because their record existed, ${report.thisInvocation.judgedExisting} existing records judged; ${usd(report.thisInvocation.usage.usd)} in ${minutes(report.thisInvocation.durationMs)}.`,
    "",
    "| Who | Model calls | Input tokens | Output tokens | Cache read tokens | Cache write tokens | Dollars |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...roles.map((role) => {
      const totals = report.thisInvocation.usage.byRole[role];
      const who = role === "agent" ? "The Agent" : role === "customer" ? "The simulated Customer" : "The judge";
      return `| ${who} | ${totals.calls} | ${totals.inputTokens} | ${totals.outputTokens} | ${totals.cacheReadTokens} | ${totals.cacheWriteTokens} | ${usd(totals.usd)} |`;
    }),
    "",
    `All invocations of this Run so far (${report.allInvocations.invocations}): ${usd(report.allInvocations.usd)} in ${minutes(report.allInvocations.durationMs)}.`,
    "Dollars are computed from the token counts the API reported and the list prices in runner/prices.ts.",
    "",
    perPlayLine(report),
    ...thisInvocationPerPlayLines(report),
  );
  const { bound } = report.thisInvocation;
  if (report.thisInvocation.stoppedByCap) {
    const plays = (count: number) => `${count} ${count === 1 ? "play" : "plays"}`;
    lines.push(
      "",
      `This invocation stopped at the spending cap of ${usd(report.thisInvocation.capUsd)}: ${plays(report.thisInvocation.played)} finished, ${plays(report.thisInvocation.abandoned)} abandoned (no record), ${plays(report.thisInvocation.notStarted)} not started; $${report.thisInvocation.usage.usd.toFixed(4)} spent. An abandoned play is not counted as passed or failed: the cap stopped one of its model calls, so it was not carried out to its end.`,
    );
  }
  if (bound) {
    lines.push("", "### The spending cap and its bound", "", ...boundLines(bound), "", "The bound assumes:", ...boundAssumptions(bound).map((line) => `- ${line}`));
  }
  if (report.errors.length > 0) {
    lines.push("", "## Errors (not counted)", "");
    for (const error of report.errors) lines.push(`- ${error.scenarioId}, play ${error.play}: the ${error.role} call failed (${error.kind}).`);
  }
  return `${lines.join("\n")}\n`;
}
