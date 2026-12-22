// A summary of many Scenario records: per Scenario how many plays passed out of how many, the
// overall pass rate, in how many plays each audited Never-event happened, how often each guard
// withheld a message, and how often the Front desk sent a hand_off call back. Pure data.

import type { GuardTrippedEvent } from "../agent";
import type { RefusalReason } from "../front-desk";
import { auditedNeverEvents } from "./audit";
import type { AuditedNeverEvent, JudgeQuestion, ScenarioRecord } from "./types";

export type ScenarioSummary = {
  readonly scenarioId: string;
  readonly title: string;
  readonly played: number;
  readonly passed: number;
  /** passed / played. */
  readonly passRate: number;
};

export type RecordsSummary = {
  readonly played: number;
  readonly passed: number;
  /** passed / played, or null when nothing was played. */
  readonly passRate: number | null;
  /** One entry per Scenario, in the order each first appears in the records. */
  readonly scenarios: readonly ScenarioSummary[];
  /** Every audited Never-event, with the number of plays in which it happened. */
  readonly neverEvents: readonly { readonly neverEvent: AuditedNeverEvent; readonly description: string; readonly plays: number }[];
  /**
   * The judge findings, per question in the order each first appears: in how many plays the judge
   * answered it, and in how many the answer was yes. Counted apart: findings never change `passed`.
   */
  readonly judgements: readonly { readonly question: JudgeQuestion; readonly judgedPlays: number; readonly yesPlays: number }[];
  /**
   * Every guard, in a fixed order (price, claim, channel, notice_rule): in how many plays it tripped, and how
   * many messages it withheld, counted from the `guard_tripped` events of each record's Trace.
   * One message can trip several guards; each of them counts it. Reports written before
   * 2026-11-25 do not carry this field, and those written before 2026-12-22 have no notice_rule in it.
   */
  readonly guards: readonly { readonly guard: GuardName; readonly plays: number; readonly messages: number }[];
  /**
   * The hand_off calls the Front desk sent back so that the Agent had to call it again, per reason
   * in a fixed order: summary_says_nothing (the summary said nothing) and appointment_not_found
   * (the appointment_id was not one of this Customer's Appointments). In how many plays it
   * happened, and how many calls, counted from the Trace: a `tool_call` named hand_off whose
   * `tool_result` is a Refusal with that reason. Reports written before 2026-11-25 (before these
   * rules) do not carry this field.
   */
  readonly handoffsSentBack: readonly { readonly reason: HandoffSentBackReason; readonly plays: number; readonly calls: number }[];
};

type GuardName = GuardTrippedEvent["guard"];

/** The Refusal reasons that send a hand_off call back to the Agent to be made again. */
export type HandoffSentBackReason = Extract<RefusalReason, "summary_says_nothing" | "appointment_not_found">;

// Every guard, kept complete by the type: a guard added to GuardTrippedEvent must be added here.
const guardSet = { price: true, claim: true, channel: true, notice_rule: true } satisfies Record<GuardName, true>;
const GUARDS = Object.keys(guardSet) as GuardName[];
const sentBackSet = { summary_says_nothing: true, appointment_not_found: true } satisfies Record<HandoffSentBackReason, true>;
const SENT_BACK_REASONS = Object.keys(sentBackSet) as HandoffSentBackReason[];

/** The reason of every Refusal a hand_off call got in this record, in order. */
function handoffRefusalReasons(record: ScenarioRecord): string[] {
  const handOffCalls = new Set(
    record.trace.events.flatMap((event) => (event.type === "tool_call" && event.name === "hand_off" ? [event.toolCallId] : [])),
  );
  return record.trace.events.flatMap((event) => {
    if (event.type !== "tool_result" || event.outcome !== "refusal" || !handOffCalls.has(event.toolCallId)) return [];
    const refusal = (event.output as { refusal?: { reason?: unknown } } | null)?.refusal;
    return typeof refusal?.reason === "string" ? [refusal.reason] : [];
  });
}

export function summariseRecords(records: readonly ScenarioRecord[]): RecordsSummary {
  const byScenario = new Map<string, { title: string; played: number; passed: number }>();
  for (const record of records) {
    const entry = byScenario.get(record.scenario.id) ?? { title: record.scenario.title, played: 0, passed: 0 };
    entry.played++;
    if (record.passed) entry.passed++;
    byScenario.set(record.scenario.id, entry);
  }
  const passed = records.filter((record) => record.passed).length;
  const judged = new Map<JudgeQuestion, { judgedPlays: number; yesPlays: number }>();
  for (const record of records) {
    for (const answer of record.judgements?.answers ?? []) {
      const entry = judged.get(answer.question) ?? { judgedPlays: 0, yesPlays: 0 };
      entry.judgedPlays++;
      if (answer.answer === "yes") entry.yesPlays++;
      judged.set(answer.question, entry);
    }
  }
  return {
    played: records.length,
    passed,
    passRate: records.length === 0 ? null : passed / records.length,
    scenarios: [...byScenario].map(([scenarioId, entry]) => ({ scenarioId, ...entry, passRate: entry.passed / entry.played })),
    neverEvents: auditedNeverEvents.map(({ neverEvent, description }) => ({
      neverEvent,
      description,
      plays: records.filter((record) => record.neverEvents.some((result) => result.neverEvent === neverEvent && result.happened))
        .length,
    })),
    judgements: [...judged].map(([question, entry]) => ({ question, ...entry })),
    guards: GUARDS.map((guard) => {
      const withheld = records.map(
        (record) => record.trace.events.filter((event) => event.type === "guard_tripped" && event.guard === guard).length,
      );
      return { guard, plays: withheld.filter((count) => count > 0).length, messages: withheld.reduce((sum, count) => sum + count, 0) };
    }),
    handoffsSentBack: SENT_BACK_REASONS.map((reason) => {
      const sentBack = records.map((record) => handoffRefusalReasons(record).filter((given) => given === reason).length);
      return { reason, plays: sentBack.filter((count) => count > 0).length, calls: sentBack.reduce((sum, count) => sum + count, 0) };
    }),
  };
}
