import { describe, expect, it } from "vitest";
import type { RunReport } from "../../../runner/report";
import { played } from "../replay/test-support";
import { measuredResults, type RunNote } from "./index";
import { fixtureReport } from "./test-support";
import { hu } from "../strings";

const titles: Readonly<Record<string, string>> = {
  "service-not-offered": "Olyan munka, amit a cég nem vállal",
  "simple-booking": "Egyszerű foglalás",
};
const titleOf = (scenarioId: string) => titles[scenarioId];

const note: RunNote = {
  model: "claude-haiku-5-5",
  appliesTo: { reportDate: "2026-11-25", invocations: 2, played: 44 },
  earlier: { date: "2026-11-24", plays: 43 },
  remeasured: { date: "2026-11-25", scenarioIds: ["service-not-offered"] },
};

/** A report in the state the note describes: 44 plays over two invocations, rebuilt on 2026-11-25. */
async function rebuiltReport(change: { date?: string; invocations?: number; played?: number; model?: "claude-haiku-5-5" | "claude-opus-5-5" } = {}) {
  const report = fixtureReport({
    model: change.model ?? "claude-haiku-5-5",
    records: [await played("simple-booking"), await played("emergency")],
    date: change.date ?? "2026-11-25",
    invocations: [
      { played: 2, agentUsd: 0.01 },
      { played: 0, agentUsd: 0 },
    ],
  });
  const rebuilt: RunReport = {
    ...report,
    summary: { ...report.summary, played: change.played ?? 44, passed: change.played ?? 44 },
    allInvocations: { ...report.allInvocations, invocations: change.invocations ?? 2 },
  };
  return rebuilt;
}

describe("A reviewed note on how a Run's plays were made", () => {
  it("says, under the result, that 43 plays ran with the earlier instructions and 1 situation was measured again after the fix", async () => {
    const [result] = measuredResults([await rebuiltReport()], hu, { notes: [note], titleOf });

    expect(result?.text.runNote).toBe(
      "A 44 lejátszásból 43 az asszisztens korábbi utasításával futott (2026. november 24.). 1 helyzetet az utasítás javítása után mértünk újra (2026. november 25.): „Olyan munka, amit a cég nem vállal”.",
    );
    expect(result?.text.date).toBe("2026. november 24.; 1 helyzet újramérve: 2026. november 25.");
  });

  it("lists several re-measured situations by their titles, separated by commas, and counts them", async () => {
    const two: RunNote = {
      ...note,
      earlier: { ...note.earlier, plays: 42 },
      remeasured: { ...note.remeasured, scenarioIds: ["service-not-offered", "simple-booking"] },
    };

    const [result] = measuredResults([await rebuiltReport()], hu, { notes: [two], titleOf });

    expect(result?.text.runNote).toBe(
      "A 44 lejátszásból 42 az asszisztens korábbi utasításával futott (2026. november 24.). 2 helyzetet az utasítás javítása után mértünk újra (2026. november 25.): „Olyan munka, amit a cég nem vállal”, „Egyszerű foglalás”.",
    );
    expect(result?.text.date).toBe("2026. november 24.; 2 helyzet újramérve: 2026. november 25.");
  });

  it("starts with the article a number read with a vowel takes: „Az 50 lejátszásból”", async () => {
    const fifty: RunNote = { ...note, appliesTo: { ...note.appliesTo, played: 50 }, earlier: { ...note.earlier, plays: 49 } };

    const [result] = measuredResults([await rebuiltReport({ played: 50 })], hu, { notes: [fifty], titleOf });

    expect(result?.text.runNote).toMatch(/^Az 50 lejátszásból 49 az asszisztens/);
  });

  type Change = Parameters<typeof rebuiltReport>[0];
  const cases: readonly (readonly [string, Change, RunNote, string])[] = [
    ["the report was rebuilt on another day", { date: "2026-11-26" }, note, "2026. november 26."],
    ["the report has another number of invocations", { invocations: 3 }, note, "2026. november 25."],
    ["the report has another number of plays", { played: 45 }, note, "2026. november 25."],
    [
      "the note's earlier and re-measured plays do not add up to the report's plays",
      {},
      { ...note, earlier: { ...note.earlier, plays: 42 } },
      "2026. november 25.",
    ],
    [
      "a re-measured Scenario has no title the page knows",
      {},
      { ...note, remeasured: { ...note.remeasured, scenarioIds: ["no-such-scenario"] } },
      "2026. november 25.",
    ],
    ["the note is for another model", { model: "claude-opus-5-5" }, note, "2026. november 25."],
  ];

  it.each(cases)("shows nothing from the note when %s", async (_case, change, given, date) => {
    const [result] = measuredResults([await rebuiltReport(change)], hu, { notes: [given], titleOf });

    expect(result?.text.runNote).toBeNull();
    expect(result?.text.date).toBe(date);
  });

  it("shows nothing for a model without a note, and no note at all when none is given", async () => {
    const report = await rebuiltReport();

    const [withOtherNotes] = measuredResults([report], hu, { notes: [{ ...note, model: "claude-opus-5-5" }], titleOf });
    const [withoutNotes] = measuredResults([report], hu);

    expect(withOtherNotes?.text.runNote).toBeNull();
    expect(withoutNotes?.text.runNote).toBeNull();
    expect(withoutNotes?.text.date).toBe("2026. november 25.");
  });
});
