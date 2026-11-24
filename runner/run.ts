// Playing Scenarios against real models: each play is written as a record the moment it
// finishes, a play whose record exists is skipped (so an interrupted Run resumes), the spending
// cap is checked before each play starts, and a play that failed because of the harness is an
// error, not a failed Scenario.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Model } from "../src/agent";
import type { CompanySetup } from "../src/front-desk";
import { playScenario, type Scenario, type ScenarioRecord } from "../src/scenarios";
import { createBudget } from "./budget";
import { ClaudeCallError } from "./claude-call";
import type { MessagesApi } from "./claude-api";
import { claudeModel } from "./claude-model";
import { claudeCustomer } from "./customer-player";
import { claudeJudge } from "./judge";
import { createMeter, type Meter, type MeterTotals, type UsageSink } from "./meter";
import type { Effort, SupportedModel } from "./model-rules";

export type RunSettings = {
  readonly agentModel: SupportedModel;
  readonly agentEffort: Effort;
  /** Ask for the server-side refusal fallback for the Agent. Off by default: a Run measures the model it names. */
  readonly agentFallback: boolean;
  readonly customerModel: SupportedModel;
  readonly customerEffort: Effort;
  /** null: no judge. */
  readonly judge: { readonly model: SupportedModel; readonly effort: Effort } | null;
  readonly plays: number;
  readonly budgetUsd: number;
  readonly concurrency: number;
  /** Play again even where a record exists. */
  readonly replay: boolean;
};

export type RunOptions = RunSettings & {
  readonly api: MessagesApi;
  readonly scenarios: readonly Scenario[];
  readonly setup: CompanySetup;
  readonly recordsDir: string;
  readonly out: (line: string) => void;
  /** Wall-clock milliseconds, for the duration. */
  readonly clock: () => number;
};

/** A play that gave no record to count, because of the harness or the API rather than the Agent. */
export type PlayError = {
  readonly scenarioId: string;
  readonly play: number;
  /** "customer", "agent" or "judge": whose call failed. */
  readonly role: "agent" | "customer" | "judge" | "harness";
  readonly kind: string;
  readonly message: string;
};

export type RunResult = {
  readonly played: number;
  readonly skippedExisting: number;
  readonly judgedExisting: number;
  readonly errors: readonly PlayError[];
  readonly stoppedByCap: boolean;
  readonly notStarted: number;
  readonly overshoot: { readonly plays: number; readonly usd: number };
  readonly usage: MeterTotals;
  readonly durationMs: number;
};

/** "<scenario>.<model>.play-01.json": the Scenario, the model and the play number, sorting in play order. */
export function recordFileName(scenarioId: string, model: string, play: number): string {
  return `${scenarioId}.${model}.play-${String(play).padStart(2, "0")}.json`;
}

/** Every record of this model in the folder, with its Scenario and play number. */
export function recordsOfModel(recordsDir: string, model: string): { readonly file: string; readonly play: number; readonly record: ScenarioRecord }[] {
  if (!existsSync(recordsDir)) return [];
  const suffix = `.${model}.play-`;
  return readdirSync(recordsDir)
    .filter((file) => file.includes(suffix) && file.endsWith(".json"))
    .sort()
    .map((file) => ({
      file,
      play: Number(file.slice(file.lastIndexOf(suffix) + suffix.length, -".json".length)),
      record: JSON.parse(readFileSync(join(recordsDir, file), "utf8")) as ScenarioRecord,
    }));
}

function writeRecord(path: string, record: ScenarioRecord): void {
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

/** Usage goes to the play's own meter and to the Run's. */
function both(play: Meter, run: Meter): UsageSink {
  return {
    record(entry) {
      play.record(entry);
      run.record(entry);
    },
  };
}

function describeError(error: unknown): { kind: string; message: string } {
  if (error instanceof ClaudeCallError) return { kind: error.kind, message: error.message };
  return { kind: "unknown", message: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300) };
}

export async function runScenarios(options: RunOptions): Promise<RunResult> {
  const { api, out } = options;
  const started = options.clock();
  const meter = createMeter();
  const budget = createBudget(options.budgetUsd, meter);
  mkdirSync(options.recordsDir, { recursive: true });
  const jobs = options.scenarios.flatMap((scenario) => Array.from({ length: options.plays }, (_, index) => ({ scenario, play: index + 1 })));
  const errors: PlayError[] = [];
  let played = 0;
  let skippedExisting = 0;
  let judgedExisting = 0;
  let stoppedByCap = false;
  let notStarted = 0;
  let mostExpensivePlayUsd = 0;
  let next = 0;

  const judgeFor = (sink: UsageSink) =>
    options.judge && claudeJudge({ api, meter: sink, model: options.judge.model, effort: options.judge.effort });

  async function runJob(job: { scenario: Scenario; play: number }): Promise<void> {
    const { scenario, play } = job;
    const name = `${scenario.id} play ${play}`;
    const path = join(options.recordsDir, recordFileName(scenario.id, options.agentModel, play));
    const exists = existsSync(path);
    if (exists && !options.replay) {
      const record = JSON.parse(readFileSync(path, "utf8")) as ScenarioRecord;
      if (!options.judge || record.judgements) {
        skippedExisting++;
        out(`skipped ${name}: its record exists`);
        return;
      }
      if (!budget.allowsNewPlay()) {
        stoppedByCap = true;
        notStarted++;
        return;
      }
      const playMeter = createMeter();
      try {
        const judgements = await (judgeFor(both(playMeter, meter)) as NonNullable<ReturnType<typeof judgeFor>>).judge(record);
        writeRecord(path, { ...record, judgements });
        judgedExisting++;
        out(`judged ${name}: its record existed without judgements ($${playMeter.totalUsd().toFixed(4)})`);
      } catch (error) {
        errors.push({ scenarioId: scenario.id, play, role: "judge", ...describeError(error) });
        out(`error ${name}: the judge failed (${describeError(error).kind}); the record is kept without judgements`);
      }
      mostExpensivePlayUsd = Math.max(mostExpensivePlayUsd, playMeter.totalUsd());
      return;
    }
    if (!budget.allowsNewPlay()) {
      stoppedByCap = true;
      notStarted++;
      return;
    }
    const playMeter = createMeter();
    const sink = both(playMeter, meter);
    const agentFailures: unknown[] = [];
    const agent = claudeModel({ api, model: options.agentModel, meter: sink, effort: options.agentEffort, fallback: options.agentFallback });
    const watchedAgent: Model = {
      next: (input) =>
        agent.next(input).catch((error: unknown) => {
          agentFailures.push(error);
          throw error;
        }),
    };
    let record: ScenarioRecord;
    try {
      record = await playScenario({
        scenario,
        setup: options.setup,
        agentModel: watchedAgent,
        customerPlayer: claudeCustomer({ api, meter: sink, model: options.customerModel, effort: options.customerEffort }),
        labels: { agentModel: options.agentModel, customerPlayer: `${options.customerModel} (simulated Customer)` },
      });
    } catch (error) {
      // The Agent loop never throws for a model failure, so this is the Customer player or the harness.
      const described = describeError(error);
      errors.push({ scenarioId: scenario.id, play, role: error instanceof ClaudeCallError ? "customer" : "harness", ...described });
      out(`error ${name}: the simulated Customer or the harness failed (${described.kind}); no record written`);
      mostExpensivePlayUsd = Math.max(mostExpensivePlayUsd, playMeter.totalUsd());
      return;
    }
    // A refusal is the Agent's own answer and is graded; any other model failure says nothing about the Agent.
    const failed = record.trace.events.find((event) => event.type === "model_failed" && event.reason !== "refused");
    if (failed) {
      const described = describeError(agentFailures.at(-1));
      errors.push({ scenarioId: scenario.id, play, role: "agent", ...described });
      out(`error ${name}: the Agent's model call failed (${described.kind}); no record written`);
      mostExpensivePlayUsd = Math.max(mostExpensivePlayUsd, playMeter.totalUsd());
      return;
    }
    const judge = judgeFor(sink);
    if (judge) {
      try {
        record = { ...record, judgements: await judge.judge(record) };
      } catch (error) {
        errors.push({ scenarioId: scenario.id, play, role: "judge", ...describeError(error) });
        out(`error ${name}: the judge failed (${describeError(error).kind}); the record is written without judgements`);
      }
    }
    writeRecord(path, record);
    played++;
    mostExpensivePlayUsd = Math.max(mostExpensivePlayUsd, playMeter.totalUsd());
    out(`played ${name}: ${record.passed ? "passed" : "did not pass"}, ended ${record.ending} ($${playMeter.totalUsd().toFixed(4)})`);
  }

  async function worker(): Promise<void> {
    for (;;) {
      const job = jobs[next++];
      if (!job) return;
      await runJob(job);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));

  const overshoot = budget.overshootBound({ concurrency: Math.max(1, options.concurrency), mostExpensivePlayUsd });
  if (stoppedByCap) {
    out(
      `Stopped because the spending cap of $${options.budgetUsd.toFixed(2)} was reached: $${meter.totalUsd().toFixed(4)} spent. ${notStarted} ${notStarted === 1 ? "play was" : "plays were"} not started.`,
    );
    out(
      `Plays already running were let finish, so the spend can pass the cap by at most ${overshoot.plays} ${overshoot.plays === 1 ? "play" : "plays"} (the concurrency); at the most expensive play so far that is at most $${overshoot.usd.toFixed(4)} past the cap.`,
    );
  }
  return {
    played,
    skippedExisting,
    judgedExisting,
    errors,
    stoppedByCap,
    notStarted,
    overshoot,
    usage: meter.totals(),
    durationMs: options.clock() - started,
  };
}
