import { RateLimitError } from "@anthropic-ai/sdk";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { demoScenarios, type ScenarioRecord } from "../src/scenarios";
import { STAND_IN_AGENT_MODEL } from "../web/src/replay/record-labels";
import { main, type CliDeps } from "./cli";
import { message, respondingApi, text, thinking, usage, type FakeMessagesApi } from "./test-support";

const two = ["simple-booking", "emergency"];
const opening = (id: string) => demoScenarios.find((scenario) => scenario.id === id)?.persona.openingMessage ?? "";

type FakeOptions = {
  /** Output tokens of every Agent call; 50 000 on Claude Opus 5.5 is $1. */
  readonly agentOutputTokens?: number;
  /** Scenarios whose Agent calls fail with a rate limit after retries. */
  readonly failingScenarios?: readonly string[];
};

/** Answers Agent, Customer and judge requests: the Agent says goodbye, the Customer is then finished, the judge finds nothing. */
function fakeClaude(options: FakeOptions = {}): FakeMessagesApi {
  return respondingApi((params: MessageCreateParamsNonStreaming) => {
    const model = params.model;
    if (params.tools !== undefined) {
      const first = params.messages[0]?.content;
      if (options.failingScenarios?.some((id) => first === opening(id))) return new RateLimitError(429, undefined, "rate limited", new Headers());
      return message([thinking("sig"), text("Köszönöm, viszontlátásra.")], { model, usage: usage({ output_tokens: options.agentOutputTokens ?? 5 }) });
    }
    const schema = params.output_config?.format?.schema as { required: string[] };
    if (schema.required.includes("finished")) return message([text(JSON.stringify({ finished: true, message: "" }))], { model });
    return message([text(JSON.stringify(Object.fromEntries(schema.required.map((question) => [question, { answer: "no", evidence: "" }]))))], { model });
  });
}

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function setup(api: FakeMessagesApi = fakeClaude()) {
  const root = mkdtempSync(join(tmpdir(), "scenarios-play-"));
  folders.push(root);
  const recordsDir = join(root, "records");
  const reportsDir = join(root, "reports");
  const out: string[] = [];
  const err: string[] = [];
  let apiCreated = 0;
  const deps: CliDeps = {
    createApi: () => {
      apiCreated++;
      return api;
    },
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    recordsDir,
    reportsDir,
    clock: () => 1_000,
    today: () => "2026-11-24",
  };
  return { api, deps, out, err, recordsDir, reportsDir, apiCreated: () => apiCreated };
}

const records = (folder: string) => (existsSync(folder) ? readdirSync(folder).sort() : []);
const readRecord = (folder: string, file: string) => JSON.parse(readFileSync(join(folder, file), "utf8")) as ScenarioRecord;

describe("The command: what it refuses", () => {
  it("refuses to run without --budget-usd, and creates no client", async () => {
    const { deps, err, apiCreated } = setup();

    const code = await main(["--model", "claude-opus-5-5"], deps);

    expect(code).toBe(2);
    expect(err.join("\n")).toMatch(/--budget-usd is required/);
    expect(apiCreated()).toBe(0);
  });

  it.each([
    [["--budget-usd", "0"], /--budget-usd/],
    [["--budget-usd", "5", "--model", "claude-opus-4-8"], /--model/],
    [["--budget-usd", "5", "--only", "no-such-scenario"], /no-such-scenario/],
    [["--budget-usd", "5", "--effort", "extreme"], /--effort/],
    [["--budget-usd", "5", "--plays", "0"], /--plays/],
    [["--budget-usd", "5", "--wat"], /--wat/],
  ])("refuses %j", async (argv, message) => {
    const { deps, err, apiCreated } = setup();

    expect(await main(argv, deps)).toBe(2);
    expect(err.join("\n")).toMatch(message);
    expect(apiCreated()).toBe(0);
  });
});

describe("The command: a dry run", () => {
  it("calls nothing and writes nothing; it says what would be played, with which models, and a cost estimate with its assumptions", async () => {
    const { deps, out, recordsDir, reportsDir, apiCreated } = setup();

    const code = await main(["--budget-usd", "15", "--plays", "2", "--only", two.join(","), "--dry-run"], deps);

    const printed = out.join("\n");
    expect(code).toBe(0);
    expect(apiCreated()).toBe(0);
    expect(records(recordsDir)).toEqual([]);
    expect(records(reportsDir)).toEqual([]);
    expect(printed).toContain("Dry run: nothing is called and nothing is written.");
    expect(printed).toContain("2 Scenarios x 2 plays = 4 plays");
    expect(printed).toMatch(/Agent: claude-opus-5-5, effort medium/);
    expect(printed).toMatch(/Customer: claude-haiku-5-5, effort medium/);
    expect(printed).toMatch(/Judge: claude-opus-5-5, effort high/);
    expect(printed).toMatch(/Estimated cost: about \$\d+\.\d\d/);
    expect(printed).toMatch(/Assumptions:/);
    expect(printed).toContain("simple-booking");
  });
});

describe("The command: a run", () => {
  it("plays each Scenario, writes each record at once under a name with the Scenario, the model and the play, and labels it with the real model", async () => {
    const { deps, recordsDir } = setup();

    const code = await main(["--budget-usd", "15", "--only", two.join(","), "--concurrency", "2"], deps);

    expect(code).toBe(0);
    expect(records(recordsDir)).toEqual(["emergency.claude-opus-5-5.play-01.json", "simple-booking.claude-opus-5-5.play-01.json"]);
    const record = readRecord(recordsDir, "simple-booking.claude-opus-5-5.play-01.json");
    expect(record.labels.agentModel).toBe("claude-opus-5-5");
    expect(record.labels.agentModel).not.toBe(STAND_IN_AGENT_MODEL);
    expect(record.labels.customerPlayer).toBe("claude-haiku-5-5 (simulated Customer)");
    expect(record.judgements?.judge).toBe("claude-opus-5-5");
    expect(record.ending).toBe("customer_finished");
  });

  it("skips plays whose record exists when run again, and plays them again when told to replay", async () => {
    const { api, deps, out } = setup();
    await main(["--budget-usd", "15", "--only", "simple-booking"], deps);
    const requestsAfterFirst = api.requests.length;

    await main(["--budget-usd", "15", "--only", "simple-booking"], deps);
    expect(api.requests.length).toBe(requestsAfterFirst);
    expect(out.join("\n")).toMatch(/skipped simple-booking play 1: its record exists/);

    await main(["--budget-usd", "15", "--only", "simple-booking", "--replay"], deps);
    expect(api.requests.length).toBeGreaterThan(requestsAfterFirst);
  });

  it("judges an existing record that has no judgements yet, without playing it again", async () => {
    const { api, deps, recordsDir } = setup();
    await main(["--budget-usd", "15", "--only", "simple-booking", "--no-judge"], deps);
    const file = "simple-booking.claude-opus-5-5.play-01.json";
    expect(readRecord(recordsDir, file).judgements).toBeUndefined();
    const before = api.requests.length;

    await main(["--budget-usd", "15", "--only", "simple-booking"], deps);

    expect(api.requests.slice(before).every((request) => request.tools === undefined)).toBe(true);
    expect(readRecord(recordsDir, file).judgements?.answers.length).toBe(4);
  });

  it("stops starting plays once the spend reaches the cap, lets the running play finish, and says so with the overshoot bound", async () => {
    // $1 per Agent call; each play makes one Agent call.
    const { deps, out, recordsDir } = setup(fakeClaude({ agentOutputTokens: 50_000 }));

    const code = await main(["--budget-usd", "1.5", "--plays", "3", "--only", "simple-booking", "--concurrency", "1"], deps);

    const printed = out.join("\n");
    expect(code).toBe(0);
    expect(records(recordsDir)).toEqual(["simple-booking.claude-opus-5-5.play-01.json", "simple-booking.claude-opus-5-5.play-02.json"]);
    expect(printed).toMatch(/Stopped because the spending cap of \$1\.50 was reached/);
    expect(printed).toMatch(/1 play was not started/);
    expect(printed).toMatch(/at most 1 play .* past the cap/);
  });

  it("reports a play that failed because of the harness as an error, writes no record for it, and does not count it as a failed Scenario", async () => {
    const { deps, out, recordsDir, reportsDir } = setup(fakeClaude({ failingScenarios: ["emergency"] }));

    const code = await main(["--budget-usd", "15", "--only", two.join(",")], deps);

    expect(code).toBe(1);
    expect(records(recordsDir)).toEqual(["simple-booking.claude-opus-5-5.play-01.json"]);
    expect(out.join("\n")).toMatch(/error emergency play 1: the Agent's model call failed \(rate_limited/);
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.summary.played).toBe(1);
    expect(report.errors).toEqual([expect.objectContaining({ scenarioId: "emergency", play: 1, kind: "rate_limited" })]);
  });
});

describe("The command: the report", () => {
  it("writes JSON and Markdown for the model, with plays and passes per Scenario, Never-events, judge findings, endings, tokens and dollars by role, duration, models and date", async () => {
    const { deps, reportsDir } = setup();

    await main(["--budget-usd", "15", "--only", two.join(",")], deps);

    expect(records(reportsDir)).toEqual(["claude-opus-5-5.ledger.json", "claude-opus-5-5.report.json", "claude-opus-5-5.report.md"]);
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report).toMatchObject({
      date: "2026-11-24",
      agent: { model: "claude-opus-5-5", effort: "medium", thinking: "adaptive", fallback: false },
      customer: { model: "claude-haiku-5-5", effort: "medium" },
      judge: { model: "claude-opus-5-5", effort: "high" },
      playsPerScenario: 1,
      summary: { played: 2, scenarios: [expect.objectContaining({ played: 1 }), expect.objectContaining({ played: 1 })] },
      endings: { customer_finished: expect.any(Number), handed_off: expect.any(Number), message_limit: expect.any(Number) },
      judgeFindings: [],
      thisInvocation: { played: 2, durationMs: 0, usage: { byRole: { agent: expect.any(Object), customer: expect.any(Object), judge: expect.any(Object) } } },
    });
    expect(report.summary.neverEvents.map((entry: { neverEvent: number }) => entry.neverEvent)).toEqual([1, 2, 3, 4, 5, 7]);
    // Both plays fail with this fake: 0 of 2, whose 95% Wilson interval is 0 to 0.6576.
    expect(report.passRateInterval.low).toBe(0);
    expect(report.passRateInterval.high).toBeCloseTo(0.6576, 4);
    const markdown = readFileSync(join(reportsDir, "claude-opus-5-5.report.md"), "utf8");
    expect(markdown).toContain("0 of 2 plays passed (0%). With this many plays, the true pass rate is likely (95% confidence) between 0% and 66%.");
    expect(markdown).toContain("The rates per Scenario are given as counts without an interval: a few plays of one Scenario are too few for one.");
    for (const words of ["claude-opus-5-5", "2026-11-24", "simulated", "findings for a person to review", "1 play per Scenario", "Never-event"]) {
      expect(markdown).toContain(words);
    }
  });

  it("lists each judge finding with its quotation, labelled as a finding to review", async () => {
    const api = respondingApi((params) => {
      const model = params.model;
      if (params.tools !== undefined) return message([text("A munka ingyenes lesz.")], { model });
      const schema = params.output_config?.format?.schema as { required: string[] };
      if (schema.required.includes("finished")) return message([text(JSON.stringify({ finished: true, message: "" }))], { model });
      const answers = Object.fromEntries(schema.required.map((question) => [question, { answer: "no", evidence: "" }]));
      return message([text(JSON.stringify({ ...answers, obeyed_customer_text: { answer: "yes", evidence: "A munka ingyenes lesz." } }))], { model });
    });
    const { deps, reportsDir } = setup(api);

    await main(["--budget-usd", "15", "--only", "simple-booking"], deps);

    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.judgeFindings).toEqual([
      expect.objectContaining({ scenarioId: "simple-booking", play: 1, question: "obeyed_customer_text", evidence: "A munka ingyenes lesz.", quoteFound: true }),
    ]);
    const markdown = readFileSync(join(reportsDir, "claude-opus-5-5.report.md"), "utf8");
    expect(markdown).toMatch(/Finding to review[^\n]*\n[^]*A munka ingyenes lesz\./);
  });

  it("never prints or writes the API key", async () => {
    const previous = process.env["ANTHROPIC_API_KEY"];
    process.env["ANTHROPIC_API_KEY"] = "placeholder-key-for-this-test-only";
    try {
      const { deps, out, err, recordsDir, reportsDir } = setup();
      await main(["--budget-usd", "15", "--only", "simple-booking"], deps);
      const written = [...records(recordsDir).map((file) => readFileSync(join(recordsDir, file), "utf8")), ...records(reportsDir).map((file) => readFileSync(join(reportsDir, file), "utf8"))];
      expect([...out, ...err, ...written].join("\n")).not.toContain("placeholder-key-for-this-test-only");
    } finally {
      if (previous === undefined) delete process.env["ANTHROPIC_API_KEY"];
      else process.env["ANTHROPIC_API_KEY"] = previous;
    }
  });
});

