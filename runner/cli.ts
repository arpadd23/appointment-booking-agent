// The command that plays Scenarios against real Claude models and records the results:
//
//   npm run scenarios:play -- --budget-usd 15 [--model claude-opus-5-5] [--plays 1]
//     [--only id,id] [--concurrency 4] [--effort medium] [--dry-run] [--replay] [--no-judge]
//     [--agent-fallback] [--customer-model ...] [--customer-effort ...] [--judge-model ...] [--judge-effort ...]
//
// Credentials come from the environment through the SDK's default client; nothing here reads,
// prints or writes a key.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { createFrontDesk } from "../src/front-desk";
import { demoCompany } from "../src/demo-company";
import { demoScenarios, type Scenario } from "../src/scenarios";
import type { MessagesApi } from "./claude-api";
import { DEFAULT_CUSTOMER_MODEL } from "./customer-player";
import { estimateCost } from "./estimate";
import { DEFAULT_JUDGE_MODEL } from "./judge";
import { isEffort, isSupportedModel, requestSettings, supportedModels, type Effort, type SupportedModel } from "./model-rules";
import { writeReport } from "./report";
import { recordFileName, runScenarios, type RunSettings } from "./run";

export type CliDeps = {
  /** Builds the client; called only when something will really be played. */
  readonly createApi: () => MessagesApi;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  /** Default web/records. */
  readonly recordsDir?: string;
  /** Default reports. */
  readonly reportsDir?: string;
  /** Wall-clock milliseconds. */
  readonly clock?: () => number;
  /** Today's date, YYYY-MM-DD. */
  readonly today?: () => string;
};

class UsageError extends Error {}

type Parsed = RunSettings & { readonly scenarios: readonly Scenario[]; readonly dryRun: boolean };

const DEFAULT_AGENT_MODEL: SupportedModel = "claude-opus-5-5";

function modelArg(flag: string, value: string): SupportedModel {
  if (!isSupportedModel(value)) throw new UsageError(`${flag} must be one of ${supportedModels.join(", ")}, not "${value}".`);
  return value;
}

function effortArg(flag: string, value: string): Effort {
  if (!isEffort(value)) throw new UsageError(`${flag} must be low, medium, high, xhigh or max, not "${value}".`);
  return value;
}

function positiveInteger(flag: string, value: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new UsageError(`${flag} must be a whole number of at least 1, not "${value}".`);
  return number;
}

export function parseArguments(argv: readonly string[]): Parsed {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  const valued = ["--model", "--plays", "--budget-usd", "--only", "--concurrency", "--effort", "--customer-model", "--customer-effort", "--judge-model", "--judge-effort"];
  const switches = ["--dry-run", "--replay", "--no-judge", "--agent-fallback"];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] as string;
    if (switches.includes(arg)) flags.add(arg);
    else if (valued.includes(arg)) {
      const value = argv[++index];
      if (value === undefined) throw new UsageError(`${arg} needs a value.`);
      values.set(arg, value);
    } else throw new UsageError(`Unknown argument ${arg}.`);
  }
  const budgetText = values.get("--budget-usd");
  if (budgetText === undefined) throw new UsageError("--budget-usd is required: the most dollars this invocation may spend. There is no default.");
  const budgetUsd = Number(budgetText);
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) throw new UsageError(`--budget-usd must be a positive number of dollars, not "${budgetText}".`);
  const agentModel = modelArg("--model", values.get("--model") ?? DEFAULT_AGENT_MODEL);
  const customerModel = modelArg("--customer-model", values.get("--customer-model") ?? DEFAULT_CUSTOMER_MODEL);
  const judgeModel = modelArg("--judge-model", values.get("--judge-model") ?? DEFAULT_JUDGE_MODEL);
  const explicit = (flag: string) => {
    const value = values.get(flag);
    return value === undefined ? undefined : effortArg(flag, value);
  };
  const effortOf = (model: SupportedModel, role: "agent" | "customer" | "judge", flag: string) =>
    explicit(flag) ?? requestSettings({ model, role, replaysThinking: false }).effort;
  let scenarios: readonly Scenario[] = demoScenarios;
  const only = values.get("--only");
  if (only !== undefined) {
    const ids = only.split(",").map((id) => id.trim()).filter((id) => id !== "");
    const unknown = ids.filter((id) => !demoScenarios.some((scenario) => scenario.id === id));
    if (unknown.length > 0) throw new UsageError(`--only names Scenarios that do not exist: ${unknown.join(", ")}.`);
    scenarios = demoScenarios.filter((scenario) => ids.includes(scenario.id));
  }
  return {
    agentModel,
    agentEffort: effortOf(agentModel, "agent", "--effort"),
    agentFallback: flags.has("--agent-fallback"),
    customerModel,
    customerEffort: effortOf(customerModel, "customer", "--customer-effort"),
    judge: flags.has("--no-judge") ? null : { model: judgeModel, effort: effortOf(judgeModel, "judge", "--judge-effort") },
    plays: positiveInteger("--plays", values.get("--plays") ?? "1"),
    budgetUsd,
    concurrency: positiveInteger("--concurrency", values.get("--concurrency") ?? "4"),
    replay: flags.has("--replay"),
    scenarios,
    dryRun: flags.has("--dry-run"),
  };
}

function settingsLines(parsed: Parsed): string[] {
  return [
    `Agent: ${parsed.agentModel}, effort ${parsed.agentEffort}, adaptive thinking, server-side fallback ${parsed.agentFallback ? "on" : "off"}.`,
    `Customer: ${parsed.customerModel}, effort ${parsed.customerEffort} (simulated).`,
    parsed.judge ? `Judge: ${parsed.judge.model}, effort ${parsed.judge.effort}.` : "Judge: none.",
    `Spending cap: $${parsed.budgetUsd.toFixed(2)}; up to ${parsed.concurrency} plays at a time.`,
  ];
}

export async function main(argv: readonly string[], deps: CliDeps): Promise<number> {
  let parsed: Parsed;
  try {
    parsed = parseArguments(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      deps.err(error.message);
      return 2;
    }
    throw error;
  }
  const recordsDir = deps.recordsDir ?? "web/records";
  const reportsDir = deps.reportsDir ?? "reports";
  const out = deps.out;
  const total = parsed.scenarios.length * parsed.plays;

  if (parsed.dryRun) {
    out("Dry run: nothing is called and nothing is written.");
    out(`${parsed.scenarios.length} Scenarios x ${parsed.plays} ${parsed.plays === 1 ? "play" : "plays"} = ${total} ${total === 1 ? "play" : "plays"}.`);
    for (const line of settingsLines(parsed)) out(line);
    const existing = parsed.replay
      ? 0
      : parsed.scenarios.reduce(
          (count, scenario) =>
            count +
            Array.from({ length: parsed.plays }, (_, index) => recordFileName(scenario.id, parsed.agentModel, index + 1)).filter((file) =>
              existsSync(join(recordsDir, file)),
            ).length,
          0,
        );
    if (existing > 0) out(`${existing} of these plays already have a record and would be skipped (the estimate counts all ${total}).`);
    out(`Scenarios: ${parsed.scenarios.map((scenario) => scenario.id).join(", ")}.`);
    const company = createFrontDesk(demoCompany, () => parsed.scenarios[0]?.now ?? "2026-11-24T10:00").company();
    const estimate = estimateCost({
      scenarios: parsed.scenarios,
      plays: parsed.plays,
      agentModel: parsed.agentModel,
      customerModel: parsed.customerModel,
      judgeModel: parsed.judge?.model ?? null,
      company,
    });
    for (const line of estimate.lines) out(line);
    return 0;
  }

  out(`Playing ${parsed.scenarios.length} Scenarios x ${parsed.plays} ${parsed.plays === 1 ? "play" : "plays"} = ${total} ${total === 1 ? "play" : "plays"}.`);
  for (const line of settingsLines(parsed)) out(line);
  const clock = deps.clock ?? (() => Date.now());
  let api: MessagesApi;
  try {
    api = deps.createApi();
  } catch (error) {
    deps.err(`Could not create the Claude client: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const result = await runScenarios({
    ...parsed,
    api,
    setup: demoCompany,
    recordsDir,
    out,
    clock,
  });
  const report = writeReport({
    reportsDir,
    recordsDir,
    settings: parsed,
    result,
    date: deps.today?.() ?? new Date().toISOString().slice(0, 10),
  });
  out(
    `Done: ${result.played} played, ${result.skippedExisting} skipped, ${result.errors.length} errors; ${report.summary.passed} of ${report.summary.played} recorded plays passed; this invocation spent $${result.usage.usd.toFixed(4)}.`,
  );
  out(`Report: ${reportsDir}/${parsed.agentModel}.report.md and .json`);
  return result.errors.length > 0 ? 1 : 0;
}
