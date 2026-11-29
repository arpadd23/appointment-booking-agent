// Playing Scenarios against real models: each play is written as a record the moment it
// finishes, a play whose record exists is skipped (so an interrupted Run resumes), the spending
// cap is checked before every model call of every role, and a play that failed because of the
// harness is an error, not a failed Scenario. A play the cap stops in the middle is abandoned:
// no record, not passed or failed, and no Handoff in its Conversation.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Model } from "../src/agent";
import type { CompanySetup } from "../src/front-desk";
import { playScenario, type Scenario, type ScenarioRecord } from "../src/scenarios";
import { createSpendingCap, DEFAULT_INPUT_ALLOWANCE_TOKENS, InputAllowanceExceeded, SpendingCapReached, spendingBound, type SpendingBound } from "./spending-cap";
import { ClaudeCallError } from "./claude-call";
import type { MessagesApi } from "./claude-api";
import { claudeModel } from "./claude-model";
import { claudeCustomer } from "./customer-player";
import { claudeJudge } from "./judge";
import { createMeter, type Meter, type MeterTotals, type Role, type UsageSink } from "./meter";
import { DEFAULT_MAX_TOKENS, type Effort, type SupportedModel } from "./model-rules";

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
  readonly spendingCapUsd: number;
  readonly concurrency: number;
  /** Play again even where a record exists. */
  readonly replay: boolean;
  /** The max_tokens of every request of every role. Default DEFAULT_MAX_TOKENS. */
  readonly maxTokens?: number;
  /** The most input tokens one call may send; a call that may send more is not made. Default DEFAULT_INPUT_ALLOWANCE_TOKENS. */
  readonly inputAllowanceTokens?: number;
};

/** The simulated Customer and the Judge ask for the refusal fallback (the skill's default); the Agent only when told to. */
const CUSTOMER_FALLBACK = true;
const JUDGE_FALLBACK = true;

/** The stated worst case of one Invocation with these settings: its total cannot exceed bound.cannotExceedUsd. */
export function runBound(settings: RunSettings): SpendingBound {
  return spendingBound({
    capUsd: settings.spendingCapUsd,
    concurrency: Math.max(1, settings.concurrency),
    maxTokens: settings.maxTokens ?? DEFAULT_MAX_TOKENS,
    inputAllowanceTokens: settings.inputAllowanceTokens ?? DEFAULT_INPUT_ALLOWANCE_TOKENS,
    agent: { model: settings.agentModel, fallback: settings.agentFallback },
    customer: { model: settings.customerModel, fallback: CUSTOMER_FALLBACK },
    judge: settings.judge && { model: settings.judge.model, fallback: JUDGE_FALLBACK },
  });
}

export type RunOptions = RunSettings & {
  readonly api: MessagesApi;
  readonly scenarios: readonly Scenario[];
  readonly setup: CompanySetup;
  readonly recordsDir: string;
  readonly out: (line: string) => void;
  /** Wall-clock milliseconds, for the duration. */
  readonly clock: () => number;
  /**
   * Called after every Play or judging that made model calls, whether it was recorded, ended in an
   * error or was abandoned at the cap, with what this Invocation has done so far. Not called for a
   * skipped Play or one the cap kept from starting.
   */
  readonly onSpent?: (soFar: InvocationSoFar) => void;
};

/** What an Invocation has done so far; at its end, what it did. */
export type InvocationSoFar = Pick<RunResult, "played" | "judgedExisting" | "usage" | "durationMs">;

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
  /** True when the spending cap stopped a model call or kept a play from starting. */
  readonly stoppedByCap: boolean;
  /** Plays (and judgings of existing records) the cap kept from starting. */
  readonly notStarted: number;
  /**
   * Plays the cap stopped in the middle: no record was written. Optional, like `bound`, only so
   * that results built by hand (the demo page's fixtures in web/) still type-check; the runner
   * always sets both.
   */
  readonly abandoned?: number;
  /** The stated worst case for this invocation. */
  readonly bound?: SpendingBound;
  /** @deprecated The old statement, "a few plays" past the cap; no longer set. Accepted from hand-made results. */
  readonly overshoot?: { readonly plays: number; readonly usd: number };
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

const whose: Readonly<Record<Role, string>> = { agent: "the Agent", customer: "the simulated Customer", judge: "the Judge" };

const plural = (count: number, word: string) => `${count} ${count === 1 ? word : `${word}s`}`;

export async function runScenarios(options: RunOptions): Promise<RunResult> {
  const { api, out } = options;
  const started = options.clock();
  const meter = createMeter();
  const bound = runBound(options);
  const cap = createSpendingCap({ capUsd: options.spendingCapUsd, meter, inputAllowanceTokens: bound.inputAllowanceTokens });
  const maxTokens = bound.maxTokens;
  mkdirSync(options.recordsDir, { recursive: true });
  const jobs = options.scenarios.flatMap((scenario) => Array.from({ length: options.plays }, (_, index) => ({ scenario, play: index + 1 })));
  const errors: PlayError[] = [];
  let played = 0;
  let skippedExisting = 0;
  let judgedExisting = 0;
  let notStarted = 0;
  let abandoned = 0;
  let next = 0;

  // Every role gets the same gate: the cap and the input allowance are asked before each call.
  const judgeFor = (sink: UsageSink) =>
    options.judge && claudeJudge({ api, meter: sink, gate: cap, model: options.judge.model, effort: options.judge.effort, fallback: JUDGE_FALLBACK, maxTokens });

  /** False when the job made no model call: its record existed and was skipped, or the cap kept it from starting. */
  async function runJob(job: { scenario: Scenario; play: number }): Promise<boolean> {
    const { scenario, play } = job;
    const name = `${scenario.id} play ${play}`;
    const path = join(options.recordsDir, recordFileName(scenario.id, options.agentModel, play));

    /** A model call the gate did not let through. True when the error was one. */
    function stoppedByGate(error: unknown, whenCapped: () => void): boolean {
      if (error instanceof SpendingCapReached) {
        whenCapped();
        return true;
      }
      if (error instanceof InputAllowanceExceeded) {
        errors.push({ scenarioId: scenario.id, play, role: error.role, kind: "input_allowance", message: error.message });
        out(`error ${name}: a call by ${whose[error.role]} may send more than the input allowance of ${error.allowanceTokens} tokens, so it was not made; no record written`);
        return true;
      }
      return false;
    }

    const exists = existsSync(path);
    if (exists && !options.replay) {
      const record = JSON.parse(readFileSync(path, "utf8")) as ScenarioRecord;
      if (!options.judge || record.judgements) {
        skippedExisting++;
        out(`skipped ${name}: its record exists`);
        return false;
      }
      if (!cap.allowsNewPlay()) {
        notStarted++;
        return false;
      }
      const playMeter = createMeter();
      try {
        const judgements = await (judgeFor(both(playMeter, meter)) as NonNullable<ReturnType<typeof judgeFor>>).judge(record);
        writeRecord(path, { ...record, judgements });
        judgedExisting++;
        out(`judged ${name}: its record existed without judgements ($${playMeter.totalUsd().toFixed(4)})`);
      } catch (error) {
        // The judge makes one call; when the cap stops it, nothing was done, as if it had not started.
        if (stoppedByGate(error, () => notStarted++)) return !(error instanceof SpendingCapReached);
        errors.push({ scenarioId: scenario.id, play, role: "judge", ...describeError(error) });
        out(`error ${name}: the judge failed (${describeError(error).kind}); the record is kept without judgements`);
      }
      return true;
    }
    if (!cap.allowsNewPlay()) {
      notStarted++;
      return false;
    }
    const playMeter = createMeter();
    const sink = both(playMeter, meter);
    const abandon = (role: Role) => () => {
      abandoned++;
      out(`abandoned ${name}: the spending cap was reached before a call by ${whose[role]}; no record written ($${playMeter.totalUsd().toFixed(4)} spent on it)`);
    };
    const agentFailures: unknown[] = [];
    const agent = claudeModel({ api, model: options.agentModel, meter: sink, gate: cap, effort: options.agentEffort, fallback: options.agentFallback, maxTokens });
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
        customerPlayer: claudeCustomer({
          api,
          meter: sink,
          gate: cap,
          model: options.customerModel,
          effort: options.customerEffort,
          fallback: CUSTOMER_FALLBACK,
          maxTokens,
        }),
        labels: { agentModel: options.agentModel, customerPlayer: `${options.customerModel} (simulated Customer)` },
      });
    } catch (error) {
      // The Agent loop lets a stop by the gate through (a HarnessStop) instead of handing off.
      if (stoppedByGate(error, abandon(error instanceof SpendingCapReached ? error.role : "agent"))) return true;
      // The Agent loop never throws for a model failure, so this is the Customer player or the harness.
      const described = describeError(error);
      errors.push({ scenarioId: scenario.id, play, role: error instanceof ClaudeCallError ? "customer" : "harness", ...described });
      out(`error ${name}: the simulated Customer or the harness failed (${described.kind}); no record written`);
      return true;
    }
    // A refusal is the Agent's own answer and is graded; any other model failure says nothing about the Agent.
    const failed = record.trace.events.find((event) => event.type === "model_failed" && event.reason !== "refused");
    if (failed) {
      const described = describeError(agentFailures.at(-1));
      errors.push({ scenarioId: scenario.id, play, role: "agent", ...described });
      out(`error ${name}: the Agent's model call failed (${described.kind}); no record written`);
      return true;
    }
    const judge = judgeFor(sink);
    if (judge) {
      try {
        record = { ...record, judgements: await judge.judge(record) };
      } catch (error) {
        // The Judge is part of the Play: a Play the cap stops before its Judge call is abandoned too.
        if (error instanceof SpendingCapReached) {
          abandon("judge")();
          return true;
        }
        const described = error instanceof InputAllowanceExceeded ? { kind: "input_allowance", message: error.message } : describeError(error);
        errors.push({ scenarioId: scenario.id, play, role: "judge", ...described });
        out(`error ${name}: the judge failed (${described.kind}); the record is written without judgements`);
      }
    }
    writeRecord(path, record);
    played++;
    out(`played ${name}: ${record.passed ? "passed" : "did not pass"}, ended ${record.ending} ($${playMeter.totalUsd().toFixed(4)})`);
    return true;
  }

  async function worker(): Promise<void> {
    for (;;) {
      const job = jobs[next++];
      if (!job) return;
      if (await runJob(job)) options.onSpent?.({ played, judgedExisting, usage: meter.totals(), durationMs: options.clock() - started });
    }
  }
  await Promise.all(Array.from({ length: bound.concurrency }, worker));

  const stoppedByCap = cap.stoppedCalls() > 0 || notStarted > 0;
  const spent = meter.totalUsd();
  if (stoppedByCap) {
    out(
      `Stopped at the spending cap of $${options.spendingCapUsd.toFixed(2)}: $${spent.toFixed(4)} spent. ${plural(played, "play")} finished, ${plural(abandoned, "play")} abandoned (no record), ${plural(notStarted, "play")} not started.`,
    );
    out(
      `The cap is checked before every model call, so the total passes it only by the calls already sent when it was reached; the total cannot exceed $${bound.cannotExceedUsd.toFixed(2)}.`,
    );
  }
  return {
    played,
    skippedExisting,
    judgedExisting,
    errors,
    stoppedByCap,
    notStarted,
    abandoned,
    bound,
    usage: meter.totals(),
    durationMs: options.clock() - started,
  };
}
