// The command that plays Scenarios against real Claude models and records the results. Its
// usage is `usage` below, printed by --help. Exit codes are `exitCodes`.
//
// Credentials come from the environment through the SDK's default client, or, with --key-file,
// from a file outside the repository (key-file.ts), handed to the client factory and never put
// into process.env. No key is printed or written: with a key in hand every line printed and every
// error of the client has it replaced by "[redacted]".

import { existsSync } from "node:fs";
import { join } from "node:path";
import { createFrontDesk } from "../src/front-desk";
import { demoCompany } from "../src/demo-company";
import { demoScenarios, type Scenario } from "../src/scenarios";
import { boundAssumptions, boundLines, DEFAULT_INPUT_ALLOWANCE_TOKENS } from "./spending-cap";
import { redactingApi, type MessagesApi } from "./claude-api";
import { DEFAULT_CUSTOMER_MODEL } from "./customer-player";
import { estimateCost } from "./estimate";
import { KeyFileError, readKeyFile, redactorOf } from "./key-file";
import { DEFAULT_JUDGE_MODEL } from "./judge";
import {
  DEFAULT_MAX_TOKENS,
  isEffort,
  isSupportedModel,
  MAX_NON_STREAMING_TOKENS,
  requestSettings,
  supportedModels,
  type Effort,
  type SupportedModel,
} from "./model-rules";
import { openInvocationLedger } from "./ledger";
import { writeReport } from "./report";
import { recordFileName, runBound, runScenarios, type RunSettings } from "./run";

/** An API key to give the client explicitly, instead of letting the SDK read the environment. */
export type ApiCredentials = { readonly apiKey: string };

export type CliDeps = {
  /**
   * Builds the client; called only when something will really be played. With --key-file it is
   * given the key from the file; without, nothing, and the SDK resolves credentials itself.
   */
  readonly createApi: (credentials?: ApiCredentials) => MessagesApi;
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

/** What the command's exit code says. */
export const exitCodes = {
  /** Every play asked for was played, skipped or judged; nothing failed. Also a dry run and --help. */
  completed: 0,
  /** The Run went to the end, but at least one play ended in an error (listed in the report, not counted). */
  completedWithErrors: 1,
  /** The arguments or the key file were refused, or the client could not be created; no model was called. */
  usageError: 2,
  /** The spending cap stopped a model call or kept a play from starting. Takes precedence over 1. */
  stoppedAtCap: 3,
} as const;

/** The smallest --max-tokens: room for some thinking and a short reply. */
const MIN_MAX_TOKENS = 1_024;
/** The smallest --max-input-tokens. The first Agent request of a Conversation alone is bounded at about 10 500 (measured 2026-11-24). */
const MIN_INPUT_ALLOWANCE_TOKENS = 1_000;
const MAX_INPUT_ALLOWANCE_TOKENS = 1_000_000;

const CAP_FLAG = "--spending-cap-usd";
/** The flag's old name, still accepted as an alias with a notice. */
const OLD_CAP_FLAG = "--budget-usd";
const OLD_CAP_FLAG_NOTICE = `Note: ${OLD_CAP_FLAG} is the old name of ${CAP_FLAG}; it still works, but use ${CAP_FLAG}.`;

export const usage: readonly string[] = [
  `npm run scenarios:play -- ${CAP_FLAG} <dollars> [options]`,
  "",
  "Plays Scenarios against Claude models and writes a record per play and a report per model.",
  "",
  `  ${CAP_FLAG} <dollars>`,
  "                           Required: the spending cap of this invocation. It is checked before every model",
  "                           call of the Agent, the simulated Customer and the Judge. Once the total has",
  "                           reached it no call is made: the Plays in progress are abandoned (no record) and",
  "                           no Play starts. The total passes the cap only by the calls already sent, at most",
  "                           one per Play in progress; the command prints the most the total can come to",
  "                           ('the total cannot exceed $X') before anything is called. The cap applies to this",
  "                           one invocation: each invocation starts from zero, and the cap does not add up",
  "                           across the invocations of a Run.",
  `  ${OLD_CAP_FLAG} <dollars>   Old name of ${CAP_FLAG}; still accepted, prints a notice.`,
  `  --max-tokens <n>         max_tokens of every request of every role (default ${DEFAULT_MAX_TOKENS}; ${MIN_MAX_TOKENS} to ${MAX_NON_STREAMING_TOKENS}).`,
  `  --max-input-tokens <n>   The most input tokens one call may send (default ${DEFAULT_INPUT_ALLOWANCE_TOKENS}; ${MIN_INPUT_ALLOWANCE_TOKENS} to ${MAX_INPUT_ALLOWANCE_TOKENS}).`,
  "                           A call that may send more is not made, and its Play is reported as an error.",
  "  --model <model>          The model of the Agent (default claude-opus-5-5).",
  "  --effort <level>         The effort of the Agent: low, medium, high, xhigh or max.",
  "  --agent-fallback         Ask for the server-side refusal fallback for the Agent (off by default).",
  "  --customer-model <model>, --customer-effort <level>, --judge-model <model>, --judge-effort <level>",
  "  --no-judge               Play without the Judge.",
  "  --plays <n>              Plays per Scenario (default 1).",
  "  --only <id,id>           Only these Scenarios.",
  "  --concurrency <n>        Plays at a time (default 4).",
  "  --replay                 Play again where a record exists.",
  "  --key-file <path>        Read the API key from this file and give it to the client, not to the environment",
  "                           (so no other program receives it). One ANTHROPIC_API_KEY=<key> line; # comments and",
  "                           other lines are ignored. The file must be outside this repository. Without it, the SDK",
  "                           finds credentials in the environment.",
  "  --dry-run                Print the plan, the estimate and the bound; call nothing, write nothing. With",
  "                           --key-file, also check that the file is readable and holds a key.",
  "  --help                   Print this text.",
  "",
  "Exit codes: 0 completed, 1 completed with errors, 2 usage error (nothing called), 3 stopped at the spending cap.",
];

class UsageError extends Error {}

type Parsed = RunSettings & {
  readonly scenarios: readonly Scenario[];
  readonly dryRun: boolean;
  readonly maxTokens: number;
  readonly inputAllowanceTokens: number;
  /** The path given with --key-file, when one was. */
  readonly keyFile: string | undefined;
  /** Lines about the arguments to print as warnings, such as the notice for an old flag name. */
  readonly notices: readonly string[];
};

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

function integerFromTo(flag: string, value: string, low: number, high: number): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < low || number > high) {
    throw new UsageError(`${flag} must be a whole number from ${low} to ${high}, not "${value}".`);
  }
  return number;
}

export function parseArguments(argv: readonly string[]): Parsed {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  const valued = [
    "--model",
    "--plays",
    CAP_FLAG,
    OLD_CAP_FLAG,
    "--only",
    "--concurrency",
    "--effort",
    "--customer-model",
    "--customer-effort",
    "--judge-model",
    "--judge-effort",
    "--max-tokens",
    "--max-input-tokens",
    "--key-file",
  ];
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
  const usedOldCapFlag = values.has(OLD_CAP_FLAG);
  if (usedOldCapFlag && values.has(CAP_FLAG)) {
    throw new UsageError(`Give ${CAP_FLAG} or its old name ${OLD_CAP_FLAG}, not both.`);
  }
  // The name the cap was given under, so an error names the flag that was typed.
  const capFlag = usedOldCapFlag ? OLD_CAP_FLAG : CAP_FLAG;
  const capText = values.get(capFlag);
  if (capText === undefined) throw new UsageError(`${CAP_FLAG} is required: the most dollars this invocation may spend. There is no default.`);
  const spendingCapUsd = Number(capText);
  if (!Number.isFinite(spendingCapUsd) || spendingCapUsd <= 0) throw new UsageError(`${capFlag} must be a positive number of dollars, not "${capText}".`);
  const maxTokens = integerFromTo("--max-tokens", values.get("--max-tokens") ?? String(DEFAULT_MAX_TOKENS), MIN_MAX_TOKENS, MAX_NON_STREAMING_TOKENS);
  const inputAllowanceTokens = integerFromTo(
    "--max-input-tokens",
    values.get("--max-input-tokens") ?? String(DEFAULT_INPUT_ALLOWANCE_TOKENS),
    MIN_INPUT_ALLOWANCE_TOKENS,
    MAX_INPUT_ALLOWANCE_TOKENS,
  );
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
    spendingCapUsd,
    concurrency: positiveInteger("--concurrency", values.get("--concurrency") ?? "4"),
    replay: flags.has("--replay"),
    maxTokens,
    inputAllowanceTokens,
    scenarios,
    dryRun: flags.has("--dry-run"),
    keyFile: values.get("--key-file"),
    notices: usedOldCapFlag ? [OLD_CAP_FLAG_NOTICE] : [],
  };
}

function settingsLines(parsed: Parsed): string[] {
  return [
    `Agent: ${parsed.agentModel}, effort ${parsed.agentEffort}, adaptive thinking, server-side fallback ${parsed.agentFallback ? "on" : "off"}.`,
    `Customer: ${parsed.customerModel}, effort ${parsed.customerEffort} (simulated), server-side fallback on.`,
    parsed.judge ? `Judge: ${parsed.judge.model}, effort ${parsed.judge.effort}, server-side fallback on.` : "Judge: none.",
    `Up to ${parsed.concurrency} ${parsed.concurrency === 1 ? "play" : "plays"} at a time.`,
    ...boundLines(runBound(parsed)),
  ];
}

export async function main(argv: readonly string[], deps: CliDeps): Promise<number> {
  if (argv.includes("--help")) {
    for (const line of usage) deps.out(line);
    return exitCodes.completed;
  }
  let parsed: Parsed;
  let apiKey: string | undefined;
  try {
    parsed = parseArguments(argv);
    // Before anything is printed, any client exists or anything is called.
    if (parsed.keyFile !== undefined) apiKey = readKeyFile(parsed.keyFile);
  } catch (error) {
    if (error instanceof UsageError || error instanceof KeyFileError) {
      deps.err(error.message);
      deps.err("Run with --help for the options.");
      return exitCodes.usageError;
    }
    throw error;
  }
  const recordsDir = deps.recordsDir ?? "web/records";
  const reportsDir = deps.reportsDir ?? "reports";
  // With a key in hand, no line goes out with it; the client's errors are redacted at the source too.
  const redact = apiKey === undefined ? (text: string) => text : redactorOf(apiKey);
  const out = (line: string) => deps.out(redact(line));
  const err = (line: string) => deps.err(redact(line));
  for (const line of parsed.notices) err(line);
  const total = parsed.scenarios.length * parsed.plays;

  if (parsed.dryRun) {
    out("Dry run: nothing is called and nothing is written.");
    // The file was read and checked above; a bad one has already ended the command.
    if (apiKey !== undefined) out("key file: readable, key present");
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
    out("The bound assumes:");
    for (const line of boundAssumptions(runBound(parsed))) out(`- ${line}`);
    return exitCodes.completed;
  }

  out(`Playing ${parsed.scenarios.length} Scenarios x ${parsed.plays} ${parsed.plays === 1 ? "play" : "plays"} = ${total} ${total === 1 ? "play" : "plays"}.`);
  for (const line of settingsLines(parsed)) out(line);
  const clock = deps.clock ?? (() => Date.now());
  let api: MessagesApi;
  try {
    api = apiKey === undefined ? deps.createApi() : redactingApi(deps.createApi({ apiKey }), redact);
  } catch (error) {
    err(`Could not create the Claude client: ${error instanceof Error ? error.message : String(error)}`);
    return exitCodes.usageError;
  }
  // One date for the ledger entry and the report. The earlier ledger entries are read here, so an
  // unreadable ledger stops the command before any model call; this Invocation's entry is then
  // written after every Play that spent, and a last time by the report.
  const date = deps.today?.() ?? new Date().toISOString().slice(0, 10);
  const ledger = openInvocationLedger({ reportsDir, settings: parsed, date });
  const result = await runScenarios({
    ...parsed,
    api,
    setup: demoCompany,
    recordsDir,
    out,
    clock,
    onSpent: (soFar) => ledger.write(soFar),
  });
  const report = writeReport({ reportsDir, recordsDir, settings: parsed, result, date, ledger });
  out(
    `Done: ${result.played} played, ${result.skippedExisting} skipped, ${result.abandoned ?? 0} abandoned at the spending cap, ${result.errors.length} errors; ${report.summary.passed} of ${report.summary.played} recorded plays passed; this invocation spent $${result.usage.usd.toFixed(4)}.`,
  );
  out(`Report: ${reportsDir}/${parsed.agentModel}.report.md and .json`);
  if (result.stoppedByCap) return exitCodes.stoppedAtCap;
  return result.errors.length > 0 ? exitCodes.completedWithErrors : exitCodes.completed;
}
