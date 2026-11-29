// Test-only: Run reports made by the runner's own report code (runner/report.ts) from records
// played with the scripted stand-in and relabelled as a real model, in a temporary folder that is
// deleted again. Nothing here is imported by the page: a test checks that (no-test-imports.test.ts).
//
// These are fixtures. Their numbers did not come from a real Run and must never reach a page.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScenarioRecord } from "../../../src/scenarios";
import type { MeterTotals, UsageTotals } from "../../../runner/meter";
import type { SupportedModel } from "../../../runner/model-rules";
import { writeReport, type RunReport } from "../../../runner/report";
import { recordFileName, type PlayError } from "../../../runner/run";

const zero: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };

function totals(agentUsd: number, customerUsd: number, judgeUsd: number): MeterTotals {
  return {
    usd: agentUsd + customerUsd + judgeUsd,
    byRole: {
      agent: { ...zero, calls: 1, usd: agentUsd },
      customer: { ...zero, calls: 1, usd: customerUsd },
      judge: judgeUsd === 0 ? zero : { ...zero, calls: 1, usd: judgeUsd },
    },
    byModel: {},
    pricedAtHighestRates: [],
    fallbackServed: { agent: 0, customer: 0, judge: 0 },
  };
}

export type FixtureInvocation = {
  /** Plays this invocation played (the rest of the records count as existing). */
  readonly played: number;
  readonly agentUsd: number;
  readonly customerUsd?: number;
  readonly judgeUsd?: number;
  readonly errors?: readonly PlayError[];
};

/**
 * Writes the records under the runner's file names for `model`, then calls writeReport once per
 * invocation, and returns the last report as the page would read it (parsed JSON).
 */
export function fixtureReport(options: {
  readonly model: SupportedModel;
  readonly records: readonly ScenarioRecord[];
  readonly playsPerScenario?: number;
  readonly date?: string;
  readonly invocations: readonly FixtureInvocation[];
}): RunReport {
  const root = mkdtempSync(join(tmpdir(), "booking-agent-fixture-report-"));
  try {
    const recordsDir = join(root, "records");
    const reportsDir = join(root, "reports");
    mkdirSync(recordsDir);
    const playsSoFar = new Map<string, number>();
    for (const record of options.records) {
      const play = (playsSoFar.get(record.scenario.id) ?? 0) + 1;
      playsSoFar.set(record.scenario.id, play);
      const labelled = { ...record, labels: { ...record.labels, agentModel: options.model } };
      writeFileSync(join(recordsDir, recordFileName(record.scenario.id, options.model, play)), JSON.stringify(labelled), "utf8");
    }
    for (const invocation of options.invocations) {
      writeReport({
        reportsDir,
        recordsDir,
        date: options.date ?? "2026-11-24",
        settings: {
          agentModel: options.model,
          agentEffort: "medium",
          agentFallback: false,
          customerModel: "claude-haiku-5-5",
          customerEffort: "medium",
          judge: { model: "claude-opus-5-5", effort: "high" },
          plays: options.playsPerScenario ?? 1,
          spendingCapUsd: 15,
          concurrency: 4,
          replay: false,
        },
        result: {
          played: invocation.played,
          skippedExisting: options.records.length - invocation.played,
          judgedExisting: 0,
          errors: invocation.errors ?? [],
          stoppedByCap: false,
          notStarted: 0,
          overshoot: { plays: 0, usd: 0 },
          usage: totals(invocation.agentUsd, invocation.customerUsd ?? 0, invocation.judgeUsd ?? 0),
          durationMs: 60_000,
        },
      });
    }
    return JSON.parse(readFileSync(join(reportsDir, `${options.model}.report.json`), "utf8")) as RunReport;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// The committed Run reports, read with the same file pattern the build uses (web/vite-data.ts:
// every `*.report.json` in reports/), unchecked, as the page receives them.
const committed = import.meta.glob<unknown>("../../../reports/*.report.json", { eager: true, import: "default" });

/** Every committed Run report, parsed and not yet checked: pass them through readReports. */
export function committedReports(): readonly unknown[] {
  return Object.values(committed);
}

/** A record with a different outcome, for fixtures: failed, a Never-event that happened, another ending. */
export function withOutcome(
  record: ScenarioRecord,
  change: { readonly passed?: boolean; readonly neverEvent?: number; readonly ending?: ScenarioRecord["ending"] },
): ScenarioRecord {
  return {
    ...record,
    passed: change.passed ?? (change.neverEvent === undefined ? record.passed : false),
    ending: change.ending ?? record.ending,
    neverEvents: record.neverEvents.map((result) =>
      result.neverEvent === change.neverEvent ? { ...result, happened: true, details: ["fixture"] } : result,
    ),
  };
}
