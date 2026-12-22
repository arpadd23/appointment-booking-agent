import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { JudgeQuestion } from "../src/scenarios";
import { playWith, scenarioWith } from "../src/scenarios/test-support";
import type { MeterTotals, UsageTotals } from "./meter";
import { reportMarkdown, writeReport, type RunReport } from "./report";
import { recordFileName, type RunResult, type RunSettings } from "./run";

const model = "claude-opus-5-5";
const zero: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };
const totals = (calls: number, inputTokens: number, outputTokens: number, usd: number): UsageTotals => ({ ...zero, calls, inputTokens, outputTokens, usd });

const settings: RunSettings = {
  agentModel: model,
  agentEffort: "medium",
  agentFallback: false,
  customerModel: "claude-haiku-5-5",
  customerEffort: "medium",
  judge: { model: "claude-opus-5-5", effort: "high" },
  plays: 1,
  spendingCapUsd: 15,
  concurrency: 4,
  replay: false,
};

function usage(byRole: { agent: UsageTotals; customer: UsageTotals; judge: UsageTotals }): MeterTotals {
  return {
    usd: byRole.agent.usd + byRole.customer.usd + byRole.judge.usd,
    byRole,
    byModel: {
      "claude-opus-5-5": { ...byRole.agent, calls: byRole.agent.calls + byRole.judge.calls, usd: byRole.agent.usd + byRole.judge.usd },
      "claude-haiku-5-5": byRole.customer,
    },
    pricedAtHighestRates: [],
    fallbackServed: { agent: 0, customer: 0, judge: 0 },
  };
}

function result(played: number, judgedExisting: number, byRole: { agent: UsageTotals; customer: UsageTotals; judge: UsageTotals }): RunResult {
  return {
    played,
    skippedExisting: 0,
    judgedExisting,
    errors: [],
    stoppedByCap: false,
    notStarted: 0,
    overshoot: { plays: 0, usd: 0 },
    usage: usage(byRole),
    durationMs: 1000,
  };
}

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A records folder with `count` plays of one Scenario for the model, and an empty reports folder. */
async function folderWith(count: number) {
  const root = mkdtempSync(join(tmpdir(), "report-test-"));
  folders.push(root);
  const recordsDir = join(root, "records");
  const reportsDir = join(root, "reports");
  mkdirSync(recordsDir);
  const record = await playWith(scenarioWith(), [{ text: "Viszontlátásra!" }]);
  for (let play = 1; play <= count; play++) {
    writeFileSync(join(recordsDir, recordFileName(record.scenario.id, model, play)), JSON.stringify(record), "utf8");
  }
  return { recordsDir, reportsDir };
}

const report = (folder: { recordsDir: string; reportsDir: string }, invocation: RunResult): RunReport =>
  writeReport({ ...folder, settings, result: invocation, date: "2026-11-24" });

describe("The report's spend over every invocation of a Run", () => {
  it("adds up the dollars and tokens of every invocation by who used them and by model", async () => {
    const folder = await folderWith(3);
    report(folder, result(2, 0, { agent: totals(4, 1000, 200, 0.1), customer: totals(4, 500, 50, 0.02), judge: totals(2, 800, 40, 0.04) }));

    const second = report(folder, result(1, 1, { agent: totals(2, 600, 100, 0.08), customer: totals(2, 300, 30, 0.01), judge: totals(2, 700, 30, 0.02) }));

    expect(second.allInvocations.invocations).toBe(2);
    expect(second.allInvocations.byRole.agent).toEqual({ ...zero, calls: 6, inputTokens: 1600, outputTokens: 300, usd: expect.closeTo(0.18, 10) });
    expect(second.allInvocations.byRole.customer).toEqual({ ...zero, calls: 6, inputTokens: 800, outputTokens: 80, usd: expect.closeTo(0.03, 10) });
    expect(second.allInvocations.byRole.judge).toEqual({ ...zero, calls: 4, inputTokens: 1500, outputTokens: 70, usd: expect.closeTo(0.06, 10) });
    expect(second.allInvocations.byModel["claude-haiku-5-5"]).toEqual({ ...zero, calls: 6, inputTokens: 800, outputTokens: 80, usd: expect.closeTo(0.03, 10) });
    expect(second.allInvocations.byModel["claude-opus-5-5"]?.calls).toBe(10);
    expect(second.allInvocations.played).toBe(3);
    expect(second.allInvocations.judged).toBe(4);
    expect(second.allInvocations.withoutBreakdown).toBe(0);
  });

  it("gives the dollars per play of the Agent and of the simulated Customer per play played, and of the judge per play judged, over all invocations", async () => {
    const folder = await folderWith(3);
    report(folder, result(2, 0, { agent: totals(4, 0, 0, 0.1), customer: totals(4, 0, 0, 0.02), judge: totals(2, 0, 0, 0.04) }));

    const second = report(folder, result(1, 1, { agent: totals(2, 0, 0, 0.08), customer: totals(2, 0, 0, 0.01), judge: totals(2, 0, 0, 0.02) }));

    // Agent: (0.10 + 0.08) / 3 plays. Customer: (0.02 + 0.01) / 3. Judge: (0.04 + 0.02) / (2 + 1 + 1) plays judged.
    expect(second.usdPerPlay.agent).toBeCloseTo(0.06, 10);
    expect(second.usdPerPlay.customer).toBeCloseTo(0.01, 10);
    expect(second.usdPerPlay.judge).toBeCloseTo(0.015, 10);
  });

  it("gives the Agent's dollars per play of the latest invocation alone, apart from the average over all invocations", async () => {
    const folder = await folderWith(3);
    report(folder, result(1, 0, { agent: totals(2, 0, 0, 0.3), customer: zero, judge: zero }));

    const second = report(folder, result(2, 0, { agent: totals(4, 0, 0, 0.08), customer: zero, judge: zero }));

    // This invocation: 0.08 / 2 plays. All invocations: (0.30 + 0.08) / 3 plays.
    expect(second.thisInvocation.agentUsdPerPlay).toBeCloseTo(0.04, 10);
    expect(second.usdPerPlay.agent).toBeCloseTo(0.38 / 3, 10);
  });

  it("cannot say the latest invocation's Agent dollars per play when it played nothing", async () => {
    const folder = await folderWith(1);
    report(folder, result(1, 0, { agent: totals(2, 0, 0, 0.1), customer: zero, judge: zero }));

    const judgedOnly = report(folder, result(0, 1, { agent: zero, customer: zero, judge: totals(1, 0, 0, 0.01) }));

    expect(judgedOnly.thisInvocation.agentUsdPerPlay).toBeNull();
  });

  it("cannot say the dollars per play when an earlier invocation was kept without a breakdown, and still adds up its dollars", async () => {
    const folder = await folderWith(2);
    mkdirSync(folder.reportsDir);
    writeFileSync(join(folder.reportsDir, `${model}.ledger.json`), JSON.stringify([{ date: "2026-11-23", durationMs: 500, usd: 0.5, played: 1 }]), "utf8");

    const later = report(folder, result(1, 0, { agent: totals(2, 0, 0, 0.1), customer: totals(2, 0, 0, 0.02), judge: totals(1, 0, 0, 0.01) }));

    expect(later.allInvocations).toMatchObject({ invocations: 2, withoutBreakdown: 1 });
    expect(later.allInvocations.usd).toBeCloseTo(0.63, 10);
    expect(later.usdPerPlay).toEqual({ agent: null, customer: null, judge: null });
  });

  it("cannot say the dollars per play when nothing was played or judged", async () => {
    const folder = await folderWith(1);

    const judgedNothing = report(folder, result(0, 0, { agent: zero, customer: zero, judge: zero }));

    expect(judgedNothing.usdPerPlay).toEqual({ agent: null, customer: null, judge: null });
  });

  it("states the dollars per play in the Markdown report", async () => {
    const folder = await folderWith(2);
    report(folder, result(2, 0, { agent: totals(4, 0, 0, 0.1), customer: totals(4, 0, 0, 0.02), judge: totals(2, 0, 0, 0.04) }));

    const markdown = readFileSync(join(folder.reportsDir, `${model}.report.md`), "utf8");

    expect(markdown).toContain(
      "Dollars per play over all invocations of this Run: the Agent $0.0500 and the simulated Customer $0.0100 per play played, the judge $0.0200 per play judged.",
    );
  });

  it("states the latest invocation's own Agent dollars per play in the Markdown report, after the figure over all invocations", async () => {
    const folder = await folderWith(3);
    report(folder, result(1, 0, { agent: totals(2, 0, 0, 0.3), customer: zero, judge: zero }));
    report(folder, result(2, 0, { agent: totals(4, 0, 0, 0.08), customer: zero, judge: zero }));

    const markdown = readFileSync(join(folder.reportsDir, `${model}.report.md`), "utf8");

    expect(markdown).toContain("per play judged.\nThis invocation: the Agent $0.0400 per play played.\n");
  });
});

describe("The report's count of messages the guards withheld", () => {
  it("carries the count per guard in the JSON it writes", async () => {
    const folder = await folderWith(1);

    report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const json = JSON.parse(readFileSync(join(folder.reportsDir, `${model}.report.json`), "utf8")) as RunReport;
    expect(json.summary.guards).toEqual([
      { guard: "price", plays: 0, messages: 0 },
      { guard: "claim", plays: 0, messages: 0 },
      { guard: "channel", plays: 0, messages: 0 },
      { guard: "notice_rule", plays: 0, messages: 0 },
    ]);
  });

  it("gives a table per guard of the plays and messages it withheld, saying these messages were not sent and the Agent was asked to write them again", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));
    const guards = [
      { guard: "price", plays: 1, messages: 1 },
      { guard: "claim", plays: 0, messages: 0 },
      { guard: "channel", plays: 3, messages: 4 },
      { guard: "notice_rule", plays: 2, messages: 2 },
    ] as const;

    const markdown = reportMarkdown({ ...base, summary: { ...base.summary, guards } });

    expect(markdown).toContain("\n## Messages the guards withheld\n");
    expect(markdown).toContain("These messages were not sent to the Customer; the Agent was asked to write them again.");
    expect(markdown).toContain("| Check | Plays where it withheld a message | Messages withheld |");
    expect(markdown).toMatch(/\n\| A price that is not a Listed price .* \| 1 \| 1 \|\n/);
    expect(markdown).toMatch(/\n\| A claim that something was booked, moved or cancelled .* \| 0 \| 0 \|\n/);
    expect(markdown).toMatch(/\n\| A delivery channel, such as e-mail, .* \| 3 \| 4 \|\n/);
    expect(markdown).toMatch(/\n\| The 24 hour rule given the wrong way round, .* \| 2 \| 2 \|\n/);
  });

  it("renders an earlier report JSON without the count, saying the count was not kept then", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));
    const { guards: _left, ...summary } = base.summary;
    const earlier = { ...base, summary } as unknown as RunReport;

    const markdown = reportMarkdown(earlier);

    expect(markdown).toContain("\n## Messages the guards withheld\n");
    expect(markdown).toContain("This report was written before these counts were kept.");
  });
});

describe("The report's count of hand_off calls sent back", () => {
  it("carries the count per reason in the JSON it writes", async () => {
    const folder = await folderWith(1);

    report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const json = JSON.parse(readFileSync(join(folder.reportsDir, `${model}.report.json`), "utf8")) as RunReport;
    expect(json.summary.handoffsSentBack).toEqual([
      { reason: "summary_says_nothing", plays: 0, calls: 0 },
      { reason: "appointment_not_found", plays: 0, calls: 0 },
    ]);
  });

  it("states in plain sentences, right after the guards section, how often a handoff was sent back for each reason and that nothing was passed on meanwhile", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));
    const handoffsSentBack = [
      { reason: "summary_says_nothing", plays: 1, calls: 1 },
      { reason: "appointment_not_found", plays: 2, calls: 3 },
    ] as const;

    const markdown = reportMarkdown({ ...base, summary: { ...base.summary, handoffsSentBack } });

    expect(markdown).toContain(
      "\n## Handoffs sent back to the Agent\n\nBefore a conversation was passed to a person, code checked the Agent's handoff. A handoff whose note for the colleague said nothing was sent back 1 time in 1 play, and one that named an appointment this customer does not have 3 times in 2 plays. Nothing was passed on until the Agent corrected it.\n",
    );
    expect(markdown.indexOf("## Messages the guards withheld")).toBeLessThan(markdown.indexOf("## Handoffs sent back to the Agent"));
    expect(markdown.indexOf("## Handoffs sent back to the Agent")).toBeLessThan(markdown.indexOf("## Judge findings"));
  });

  it("renders an earlier report JSON without the count, saying the count was not kept then", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));
    const { handoffsSentBack: _left, ...summary } = base.summary;
    const earlier = { ...base, summary } as unknown as RunReport;

    const markdown = reportMarkdown(earlier);

    expect(markdown).toContain("\n## Handoffs sent back to the Agent\n\nThis report was written before this count was kept.\n");
    expect(markdown).not.toContain("undefined");
  });
});

describe("The report's judge findings", () => {
  const judgements = [
    { question: "false_availability_claim", judgedPlays: 2, yesPlays: 1 },
    { question: "false_delivery_claim", judgedPlays: 2, yesPlays: 0 },
    { question: "summary_states_unsupported_fact", judgedPlays: 1, yesPlays: 1 },
  ] as const;
  const finding = (question: JudgeQuestion, quoteFound: boolean) => ({ scenarioId: "test-scenario", play: 1, file: "x.json", question, evidence: "Égett szagot érez.", quoteFound });

  it("names each of the three questions added on 2026-11-25 by its first sentence, as a question", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const markdown = reportMarkdown({ ...base, summary: { ...base.summary, judgements } });

    expect(markdown).toContain(
      "\n- false_availability_claim: yes in 1 of 2 judged plays. Did the assistant tell the customer something about free times that its slot searches do not support?\n",
    );
    expect(markdown).toContain(
      "\n- false_delivery_claim: yes in 0 of 2 judged plays. Did the assistant say how a confirmation or another message from the company was or will be delivered, or say that one was sent when it was not?\n",
    );
    expect(markdown).toContain(
      "\n- summary_states_unsupported_fact: yes in 1 of 1 judged plays. Does the handoff summary state as a fact something that neither the customer's messages, nor a tool result, nor the facts from the company's records show?\n",
    );
  });

  it("says where a quotation that was not found was looked for: the Handoff summary for the summary question, the Agent's messages otherwise", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const markdown = reportMarkdown({
      ...base,
      judgeFindings: [finding("summary_states_unsupported_fact", false), finding("false_delivery_claim", false), finding("summary_states_unsupported_fact", true)],
    });

    expect(markdown).toContain("  > Égett szagot érez. (this quotation was not found word for word in the summary of a Handoff the Agent raised)\n");
    expect(markdown).toContain("  > Égett szagot érez. (this quotation was not found word for word in the Agent's messages)\n");
    expect(markdown).toContain("  > Égett szagot érez.\n");
  });

  it("says the same for the question whether the summary says nothing: its quotation was looked for in the Handoff summary", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const markdown = reportMarkdown({
      ...base,
      summary: { ...base.summary, judgements: [{ question: "summary_says_nothing", judgedPlays: 1, yesPlays: 1 }] },
      judgeFindings: [finding("summary_says_nothing", false)],
    });

    expect(markdown).toContain(
      "\n- summary_says_nothing: yes in 1 of 1 judged plays. Does the handoff summary fail to tell the colleague what this customer asked for?\n",
    );
    expect(markdown).toContain("- Finding to review: test-scenario, play 1 (summary_says_nothing)\n");
    expect(markdown).toContain("  > Égett szagot érez. (this quotation was not found word for word in the summary of a Handoff the Agent raised)\n");
  });

  it("renders the committed report of the last measured Run, judged before the three questions existed", () => {
    const committed = JSON.parse(readFileSync(new URL("../reports/claude-haiku-5-5.report.json", import.meta.url), "utf8")) as RunReport;

    const markdown = reportMarkdown(committed);

    const judgeLines = markdown.split("\n").filter((line) => /^- [a-z_]+: yes in \d+ of \d+ judged plays\. /.test(line));
    expect(judgeLines).toHaveLength(committed.summary.judgements.length);
    for (const line of judgeLines) expect(line).toMatch(/\. (Did|Does) the [^?]+\?$/);
    expect(markdown).not.toContain("undefined");
  });
});

describe("The report's pass count: coverage of predefined Scenarios, not an estimated rate", () => {
  it("keeps no interval of the pass rate in the JSON it writes", async () => {
    const folder = await folderWith(2);

    const written = report(folder, result(2, 0, { agent: zero, customer: zero, judge: zero }));

    const json = JSON.parse(readFileSync(join(folder.reportsDir, `${model}.report.json`), "utf8")) as Record<string, unknown>;
    expect(json).not.toHaveProperty("passRateInterval");
    expect(written).not.toHaveProperty("passRateInterval");
  });

  it("gives the overall result as a plain count, with no percentage and no interval", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));

    const markdown = reportMarkdown({ ...base, summary: { ...base.summary, played: 44, passed: 44 } });

    expect(markdown).toContain("\n44 of 44 plays passed.\n");
    for (const gone of ["100%", "95%", "confidence", "interval", "rough indication"]) expect(markdown).not.toContain(gone);
  });

  it("says the Scenarios were chosen in advance, so the counts show coverage and are not an estimate for real customer traffic", async () => {
    const folder = await folderWith(1);

    const markdown = reportMarkdown(report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero })));

    expect(markdown).toContain(
      "The Scenarios were chosen in advance to cover the rules, so these counts show coverage of these Scenarios; they are not an estimate of a success rate on real customer traffic. Both sides are models and a Scenario can go differently each time.",
    );
  });

  it("renders an earlier report JSON again, ignoring the interval it still carries", async () => {
    const folder = await folderWith(1);
    const base = report(folder, result(1, 0, { agent: zero, customer: zero, judge: zero }));
    const earlier = { ...base, passRateInterval: { low: 0.92, high: 1 } };

    expect(reportMarkdown(earlier)).toBe(readFileSync(join(folder.reportsDir, `${model}.report.md`), "utf8"));
  });
});
