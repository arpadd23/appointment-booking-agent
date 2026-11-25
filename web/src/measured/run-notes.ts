// Hand-written, reviewed context for a Run, one entry per Agent model: facts a report cannot
// hold, such as which plays ran with earlier instructions. This is NOT measured data. Each note
// names the exact report state it describes (appliesTo); the page shows it only while the
// report is in that state (see apply-note.ts). Update or remove a note whenever its report
// changes: run-notes.committed.test.ts fails until you do.

export type RunNote = {
  readonly model: string;
  /** The report this note describes: its date, its number of invocations and its plays. */
  readonly appliesTo: { readonly reportDate: string; readonly invocations: number; readonly played: number };
  /** The plays made earlier, with the Agent's earlier instructions. */
  readonly earlier: { readonly date: string; readonly plays: number };
  /** The Scenarios played again after the instructions were corrected. */
  readonly remeasured: { readonly date: string; readonly scenarioIds: readonly string[] };
};

// Empty as of 2026-11-25: all 44 Scenarios were played again in one Run (commit a242d1f), so
// every shipped Record comes from one invocation with the same instructions and nothing is mixed.
// The note for the earlier mixed Run (43 plays of 2026-11-24, service-not-offered re-measured on
// 2026-11-25) is in the git history. Add a note here when a Run is mixed again.
export const runNotes: readonly RunNote[] = [];
