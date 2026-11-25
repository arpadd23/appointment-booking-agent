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

export const runNotes: readonly RunNote[] = [
  {
    // The trial Run of 2026-11-24 played all 44 Scenarios. After the Agent's instructions were
    // corrected, only service-not-offered was played again, on 2026-11-25 (commit 28cc98a).
    model: "claude-haiku-5-5",
    appliesTo: { reportDate: "2026-11-25", invocations: 2, played: 44 },
    earlier: { date: "2026-11-24", plays: 43 },
    remeasured: { date: "2026-11-25", scenarioIds: ["service-not-offered"] },
  },
];
