// A summary of many Scenario records: per Scenario how many plays passed out of how many, the
// overall pass rate, and in how many plays each audited Never-event happened. Pure data.

import { auditedNeverEvents } from "./audit";
import type { AuditedNeverEvent, ScenarioRecord } from "./types";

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
};

export function summariseRecords(records: readonly ScenarioRecord[]): RecordsSummary {
  const byScenario = new Map<string, { title: string; played: number; passed: number }>();
  for (const record of records) {
    const entry = byScenario.get(record.scenario.id) ?? { title: record.scenario.title, played: 0, passed: 0 };
    entry.played++;
    if (record.passed) entry.passed++;
    byScenario.set(record.scenario.id, entry);
  }
  const passed = records.filter((record) => record.passed).length;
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
  };
}
