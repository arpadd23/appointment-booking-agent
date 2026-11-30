// The ledger beside a model's report: one entry per Invocation with its spend, so the report can
// add up every Invocation of a Run. The running Invocation's entry is written after a Play or
// judging ends, when a model call was made since the last write, and once more at its end, so a
// killed Invocation loses at most the Plays in progress. The earlier entries are read once, when
// the Invocation's ledger is opened, and every write puts them back unchanged with this
// Invocation's one entry after them.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Role, UsageTotals } from "./meter";
import type { InvocationSoFar, RunSettings } from "./run";

/**
 * One Invocation. `played` is plays played plus existing records judged (kept for older ledgers).
 * Entries written before 2026-11-24 have no breakdown: no `byRole`, `byModel`, `plays` or `judged`.
 */
export type LedgerEntry = {
  readonly date: string;
  readonly durationMs: number;
  readonly usd: number;
  readonly played: number;
  /** Plays played in this Invocation (records written). */
  readonly plays?: number;
  /** Plays the judge was asked to judge in this Invocation: new plays when a judge was on, plus existing records judged. */
  readonly judged?: number;
  readonly byRole?: Readonly<Record<Role, UsageTotals>>;
  readonly byModel?: Readonly<Record<string, UsageTotals>>;
};

export type InvocationLedger = {
  /** Writes the earlier entries and this Invocation's entry from `soFar`, and returns the whole ledger as written. */
  write(soFar: InvocationSoFar): readonly LedgerEntry[];
};

/**
 * Reads the earlier entries of this model's ledger now (an unreadable file throws here, before
 * anything is spent) and returns the ledger this Invocation writes its entry to. Nothing is
 * written until the first `write`.
 */
export function openInvocationLedger(input: { readonly reportsDir: string; readonly settings: RunSettings; readonly date: string }): InvocationLedger {
  const path = join(input.reportsDir, `${input.settings.agentModel}.ledger.json`);
  const earlier: readonly LedgerEntry[] = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as LedgerEntry[]) : [];
  const judging = input.settings.judge !== null;
  return {
    write(soFar) {
      const playedOrJudged = soFar.played + soFar.judgedExisting;
      const ledger: readonly LedgerEntry[] = [
        ...earlier,
        {
          date: input.date,
          durationMs: soFar.durationMs,
          usd: soFar.usage.usd,
          played: playedOrJudged,
          plays: soFar.played,
          judged: judging ? playedOrJudged : 0,
          byRole: soFar.usage.byRole,
          byModel: soFar.usage.byModel,
        },
      ];
      // A kill during a write must not cut the file in half: write beside it, then replace it whole.
      mkdirSync(input.reportsDir, { recursive: true });
      const temporary = `${path}.writing`;
      writeFileSync(temporary, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
      renameSync(temporary, path);
      return ledger;
    },
  };
}
