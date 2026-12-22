import { APIConnectionError, RateLimitError } from "@anthropic-ai/sdk";
import type { BetaUsage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { demoCompany } from "../src/demo-company";
import { demoScenarios, type ScenarioRecord } from "../src/scenarios";
import { STAND_IN_AGENT_MODEL } from "../web/src/replay/record-labels";
import { main, parseArguments, type CliDeps } from "./cli";
import { writeReport } from "./report";
import { runScenarios } from "./run";
import { message, respondingApi, text, thinking, toolUse, usage, type FakeMessagesApi } from "./test-support";

const two = ["simple-booking", "emergency"];
const opening = (id: string) => demoScenarios.find((scenario) => scenario.id === id)?.persona.openingMessage ?? "";

type FakeOptions = {
  /** Output tokens of every Agent call; 50 000 on Claude Opus 5.5 is $1. */
  readonly agentOutputTokens?: number;
  /** Scenarios whose Agent calls fail with a rate limit after retries. */
  readonly failingScenarios?: readonly string[];
  /** The usage of every response of every role, overriding the defaults above. */
  readonly usage?: BetaUsage;
  /** The Agent's first call of a Conversation asks for the price list, so the Play needs a second Agent call. */
  readonly agentListsServicesFirst?: boolean;
  /** The usage of every response by role, overriding the options above. */
  readonly usageByRole?: { readonly agent: BetaUsage; readonly customer: BetaUsage; readonly judge: BetaUsage };
};

/** Answers Agent, Customer and judge requests: the Agent says goodbye, the Customer is then finished, the judge finds nothing. */
function fakeClaude(options: FakeOptions = {}): FakeMessagesApi {
  return respondingApi((params: MessageCreateParamsNonStreaming) => {
    const model = params.model;
    if (params.tools !== undefined) {
      const first = params.messages[0]?.content;
      if (options.failingScenarios?.some((id) => first === opening(id))) return new RateLimitError(429, undefined, "rate limited", new Headers());
      if (options.agentListsServicesFirst && params.messages.length === 1) {
        return message([thinking("sig"), toolUse("toolu_1", "list_services", {})], { model, usage: usage({ output_tokens: options.agentOutputTokens ?? 5 }) });
      }
      return message([thinking("sig"), text("Köszönöm, viszontlátásra.")], {
        model,
        usage: options.usageByRole?.agent ?? options.usage ?? usage({ output_tokens: options.agentOutputTokens ?? 5 }),
      });
    }
    const schema = params.output_config?.format?.schema as { required: string[] };
    const given = (role: "customer" | "judge") => {
      const chosen = options.usageByRole?.[role] ?? options.usage;
      return chosen === undefined ? {} : { usage: chosen };
    };
    if (schema.required.includes("finished")) return message([text(JSON.stringify({ finished: true, message: "" }))], { model, ...given("customer") });
    return message([text(JSON.stringify(Object.fromEntries(schema.required.map((question) => [question, { answer: "no", evidence: "" }]))))], {
      model,
      ...given("judge"),
    });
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
  const credentials: unknown[] = [];
  const deps: CliDeps = {
    createApi: (given) => {
      apiCreated++;
      credentials.push(given);
      return api;
    },
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    recordsDir,
    reportsDir,
    clock: () => 1_000,
    today: () => "2026-11-24",
  };
  return { api, deps, out, err, recordsDir, reportsDir, apiCreated: () => apiCreated, credentials };
}

/** A made-up value; it does not look like a real key. */
const fakeKey = "placeholder-key-for-this-test-only";

/** Writes a key file into a new temporary folder outside the repository and returns its path. */
function keyFile(content: string | Buffer, name = "anthropic.env"): string {
  const folder = mkdtempSync(join(tmpdir(), "key-file-"));
  folders.push(folder);
  const file = join(folder, name);
  writeFileSync(file, content);
  return file;
}

/** Runs body with ANTHROPIC_API_KEY set to value (or unset), and restores it afterwards. */
async function withEnvKey(value: string | undefined, body: () => Promise<void>): Promise<void> {
  const previous = process.env["ANTHROPIC_API_KEY"];
  if (value === undefined) delete process.env["ANTHROPIC_API_KEY"];
  else process.env["ANTHROPIC_API_KEY"] = value;
  try {
    await body();
  } finally {
    if (previous === undefined) delete process.env["ANTHROPIC_API_KEY"];
    else process.env["ANTHROPIC_API_KEY"] = previous;
  }
}

const run = ["--spending-cap-usd", "15", "--only", "simple-booking"];

describe("The command: --key-file", () => {
  it.each([
    ["unset", undefined],
    ["set to another value", "env-placeholder-not-a-key"],
  ])("passes the key from the file to the client factory and leaves ANTHROPIC_API_KEY as it was (%s)", async (_, envValue) => {
    await withEnvKey(envValue, async () => {
      const { deps, credentials } = setup();

      const code = await main([...run, "--key-file", keyFile(`ANTHROPIC_API_KEY=${fakeKey}\n`)], deps);

      expect(code).toBe(0);
      expect(credentials).toEqual([{ apiKey: fakeKey }]);
      expect(process.env["ANTHROPIC_API_KEY"]).toBe(envValue);
    });
  });

  it.each([
    ["comment and blank lines", `# the key for the runner\n\n   \n# ANTHROPIC_API_KEY=commented-out\nANTHROPIC_API_KEY=${fakeKey}\n\n`],
    ["spaces around the name and the value", `  ANTHROPIC_API_KEY \t=  ${fakeKey}  \n`],
    ["double quotes", `ANTHROPIC_API_KEY="${fakeKey}"\n`],
    ["single quotes", `ANTHROPIC_API_KEY='${fakeKey}'\n`],
    ["spaces outside the quotes", `ANTHROPIC_API_KEY = "${fakeKey}" \n`],
    ["a byte order mark", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`ANTHROPIC_API_KEY=${fakeKey}\n`)])],
    ["Windows line ends", `# note\r\nANTHROPIC_API_KEY=${fakeKey}\r\nOTHER=1\r\n`],
    ["no line end at the end", `ANTHROPIC_API_KEY=${fakeKey}`],
    ["other settings before and after", `ANTHROPIC_BASE_URL=http://localhost\nNOT_THE_KEY=x\nANTHROPIC_API_KEY=${fakeKey}\nANTHROPIC_API_KEY_OLD=other\n`],
  ])("reads the key from a file with %s", async (_, content) => {
    const { deps, credentials } = setup();

    expect(await main([...run, "--key-file", keyFile(content)], deps)).toBe(0);
    expect(credentials).toEqual([{ apiKey: fakeKey }]);
  });

  const missingFile = () => join(keyFile("ANTHROPIC_API_KEY=x\n"), "..", "no-such-file.env");
  it.each([
    ["the file does not exist", missingFile, /does not exist/],
    ["the file is a folder, so it cannot be read", () => join(keyFile(""), ".."), /cannot be read/],
    ["it has no ANTHROPIC_API_KEY line", () => keyFile(`# nothing here\nOTHER_KEY=${fakeKey}\nANTHROPIC_API_KEY_OLD=${fakeKey}\n`), /no ANTHROPIC_API_KEY line/],
    ["the value is empty", () => keyFile("ANTHROPIC_API_KEY=\n"), /ANTHROPIC_API_KEY is empty/],
    ["the value is only spaces", () => keyFile("ANTHROPIC_API_KEY =   \n"), /ANTHROPIC_API_KEY is empty/],
    ["the value is an empty pair of quotes", () => keyFile('ANTHROPIC_API_KEY=""\n'), /ANTHROPIC_API_KEY is empty/],
  ])("refuses, as a usage error and before any client exists, when %s; the message names the file", async (_, file, reason) => {
    const { api, deps, err, out, recordsDir, reportsDir, apiCreated } = setup();
    const path = file();

    const code = await main([...run, "--key-file", path], deps);

    expect(code).toBe(2);
    expect(apiCreated()).toBe(0);
    expect(api.requests).toEqual([]);
    expect(err[0]).toContain(path);
    expect(err[0]).toMatch(reason);
    expect(out).toEqual([]);
    expect(records(recordsDir)).toEqual([]);
    expect(records(reportsDir)).toEqual([]);
  });

  // The repository: the folder of this package.json. The files named below are never created; the
  // location is refused before the file is opened, which is why the message is not "does not exist".
  const repo = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const slashed = repo.split(sep).join("/");
  const backslash = String.fromCharCode(92);
  const swapCase = (letter: string) => (letter === letter.toLowerCase() ? letter.toUpperCase() : letter.toLowerCase());
  const insideRepo: [string, () => string][] = [
    ["a file in its top folder", () => `${slashed}/anthropic.env`],
    ["a file in a folder below it", () => `${slashed}/web/records/anthropic.env`],
    ["a path through ..", () => `${slashed}/runner/../secrets/anthropic.env`],
    ["a path that leaves and enters it again through ..", () => `${slashed}/../${basename(repo)}/anthropic.env`],
    ["a relative path", () => relative(process.cwd(), join(repo, "runner", "anthropic.env"))],
    ["the repository folder itself", () => slashed],
  ];
  // Skipped elsewhere, not left out: the README's test count must be the same on every platform.
  const insideRepoOnWindows: [string, () => string][] = [
    ["a path with the other case of the drive letter", () => `${swapCase(slashed.charAt(0))}${slashed.slice(1)}/anthropic.env`],
    ["a path in back slashes", () => `${slashed.split("/").join(backslash)}${backslash}anthropic.env`],
    ["a path in mixed slashes and other letter case", () => `${slashed.toUpperCase()}/runner${backslash}anthropic.env`],
  ];
  it("knows where the repository is", () => {
    expect(existsSync(join(repo, "package.json"))).toBe(true);
  });

  const refusesKeyFile = async (_: string, file: () => string) => {
    const { deps, err, out, apiCreated } = setup();
    const path = file();

    const code = await main([...run, "--key-file", path], deps);

    expect(code).toBe(2);
    expect(apiCreated()).toBe(0);
    expect(out).toEqual([]);
    expect(err[0]).toContain(path);
    expect(err[0]).toMatch(/inside this project's repository/);
  };
  const keyFileTitle = "refuses a key file inside the repository, written as %s, before reading it";
  it.each(insideRepo)(keyFileTitle, refusesKeyFile);
  it.skipIf(process.platform !== "win32").each(insideRepoOnWindows)(keyFileTitle, refusesKeyFile);

  /** Everything the command printed and every file under the records and reports folders. */
  const everything = (given: ReturnType<typeof setup>) => {
    const files = (folder: string) =>
      existsSync(folder)
        ? readdirSync(folder, { recursive: true, withFileTypes: true })
            .filter((entry) => entry.isFile())
            .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
        : [];
    return [...given.out, ...given.err, ...files(given.recordsDir), ...files(given.reportsDir)].join("\n");
  };
  const fileOfKey = () => keyFile(`ANTHROPIC_API_KEY="${fakeKey}"\n`);

  it("prints and writes no part of the key in a run", async () => {
    const given = setup();

    expect(await main([...run, "--plays", "2", "--key-file", fileOfKey()], given.deps)).toBe(0);

    expect(records(given.recordsDir)).toHaveLength(2);
    expect(everything(given)).not.toContain(fakeKey);
  });

  it.each([
    ["the Agent's call fails with an API error", () => new APIConnectionError({ message: `Connection error; headers x-api-key: ${fakeKey}` })],
    ["the Agent's call fails with an unknown error", () => new Error(`socket closed while sending x-api-key: ${fakeKey}`)],
  ])("prints and writes no part of the key when %s whose message contains it", async (_, failure) => {
    const given = setup(respondingApi((params) => (params.tools !== undefined ? failure() : message([text("{}")]))));

    const code = await main([...run, "--no-judge", "--key-file", fileOfKey()], given.deps);

    expect(code).toBe(1);
    expect(records(given.reportsDir).length).toBeGreaterThan(0);
    expect(everything(given)).toContain("[redacted]");
    expect(everything(given)).not.toContain(fakeKey);
  });

  it("prints no part of the key when the client cannot be created with an error whose message contains it", async () => {
    const given = setup();
    const deps: CliDeps = {
      ...given.deps,
      createApi: () => {
        throw new Error(`bad key ${fakeKey}`);
      },
    };

    expect(await main([...run, "--key-file", fileOfKey()], deps)).toBe(2);
    expect(given.err.join("\n")).toContain("Could not create the Claude client");
    expect(everything(given)).not.toContain(fakeKey);
  });

  it("in a dry run, checks the file and says so, creates no client and prints no part of the key", async () => {
    const given = setup();

    const code = await main([...run, "--dry-run", "--key-file", fileOfKey()], given.deps);

    expect(code).toBe(0);
    expect(given.apiCreated()).toBe(0);
    expect(given.out).toContain("key file: readable, key present");
    expect(records(given.recordsDir)).toEqual([]);
    expect(records(given.reportsDir)).toEqual([]);
    expect(everything(given)).not.toContain(fakeKey);
  });

  it("in a dry run, refuses a bad file as a usage error before printing the plan", async () => {
    const given = setup();
    const path = keyFile("ANTHROPIC_API_KEY=''\n");

    const code = await main([...run, "--dry-run", "--key-file", path], given.deps);

    expect(code).toBe(2);
    expect(given.apiCreated()).toBe(0);
    expect(given.out).toEqual([]);
    expect(given.err).toEqual([`--key-file ${path}: ANTHROPIC_API_KEY is empty.`, "Run with --help for the options."]);
  });

  it("in a dry run without --key-file, says nothing about a key file", async () => {
    const given = setup();

    expect(await main([...run, "--dry-run"], given.deps)).toBe(0);
    expect(given.out.join("\n")).not.toMatch(/key file/);
  });

  it("without --key-file, gives the client factory no key, so the SDK resolves credentials as before", async () => {
    const given = setup();

    expect(await main(run, given.deps)).toBe(0);
    expect(given.credentials).toEqual([undefined]);
  });

  it("is described by --help: what it is for, the file format, and that the file must be outside the repository", async () => {
    const given = setup();

    expect(await main(["--help"], given.deps)).toBe(0);

    const printed = given.out.join(" ");
    expect(printed).toContain("--key-file <path>");
    expect(printed).toMatch(/not.*environment/);
    expect(printed).toContain("ANTHROPIC_API_KEY=");
    expect(printed).toMatch(/outside this repository/);
  });

  it("does not take a folder beside the repository whose name starts the same for the repository", async () => {
    const { deps, err } = setup();
    const path = `${slashed}-sibling/anthropic.env`;

    expect(await main([...run, "--key-file", path], deps)).toBe(2);
    expect(err[0]).toBe(`--key-file ${path}: the file does not exist.`);
  });
});

const records = (folder: string) => (existsSync(folder) ? readdirSync(folder).sort() : []);
const readRecord = (folder: string, file: string) => JSON.parse(readFileSync(join(folder, file), "utf8")) as ScenarioRecord;

describe("The command: what it refuses", () => {
  it("refuses to run without --spending-cap-usd, and creates no client", async () => {
    const { deps, err, apiCreated } = setup();

    const code = await main(["--model", "claude-opus-5-5"], deps);

    expect(code).toBe(2);
    expect(err.join("\n")).toMatch(/--spending-cap-usd is required/);
    expect(apiCreated()).toBe(0);
  });

  it.each([
    [["--spending-cap-usd", "0"], /--spending-cap-usd must be a positive number/],
    [["--budget-usd", "0"], /--budget-usd must be a positive number/],
    [["--spending-cap-usd", "5", "--model", "claude-opus-4-8"], /--model/],
    [["--spending-cap-usd", "5", "--only", "no-such-scenario"], /no-such-scenario/],
    [["--spending-cap-usd", "5", "--effort", "extreme"], /--effort/],
    [["--spending-cap-usd", "5", "--plays", "0"], /--plays/],
    [["--spending-cap-usd", "5", "--wat"], /--wat/],
    [["--spending-cap-usd", "5", "--max-tokens", "500"], /--max-tokens must be a whole number from 1024 to 21333/],
    [["--spending-cap-usd", "5", "--max-tokens", "64000"], /--max-tokens/],
    [["--spending-cap-usd", "5", "--max-input-tokens", "abc"], /--max-input-tokens/],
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

    const code = await main(["--spending-cap-usd", "15", "--plays", "2", "--only", two.join(","), "--dry-run"], deps);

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

  it("describes the cap as it behaves and states the most the total can come to, with what that assumes", async () => {
    const { deps, out } = setup();
    const sonnet = ["--model", "claude-sonnet-5-5", "--customer-model", "claude-sonnet-5-5", "--judge-model", "claude-sonnet-5-5"];

    await main(["--spending-cap-usd", "0.5", "--only", "simple-booking", "--concurrency", "1", "--max-tokens", "8000", ...sonnet, "--dry-run"], deps);

    const printed = out.join(" | ");
    expect(printed).toContain("Spending cap: $0.50, checked before every model call of the Agent, the Customer and the Judge.");
    expect(printed).toContain("the Plays in progress are abandoned (no record) and no Play starts");
    expect(printed).toContain("Each call: at most 8000 output tokens (max_tokens) and at most 60000 input tokens");
    expect(printed).toContain("Worst call, every attempt included: the Agent $0.23, the Customer $0.46, the Judge $0.46.");
    expect(printed).toContain("the total cannot exceed $0.96 (the cap $0.50 plus $0.46)");
    expect(printed).toContain("The bound assumes:");
    expect(printed).not.toMatch(/let finish|a few plays/);
  });
});

describe("The command: --spending-cap-usd and its old name --budget-usd", () => {
  const notice = "Note: --budget-usd is the old name of --spending-cap-usd; it still works, but use --spending-cap-usd.";

  it.each([
    ["--spending-cap-usd", []],
    ["--budget-usd", [notice]],
  ])("sets the cap with %s and prints %j as warnings", async (flag, warnings) => {
    const { deps, out, err } = setup();

    expect(await main([flag, "0.5", "--only", "simple-booking", "--dry-run"], deps)).toBe(0);

    expect(out.join(" | ")).toContain("Spending cap: $0.50, checked before every model call");
    expect(err).toEqual(warnings);
  });

  it("refuses both flags together as a usage error that names both, before any client exists", async () => {
    const { api, deps, out, err, apiCreated } = setup();

    const code = await main(["--spending-cap-usd", "5", "--budget-usd", "5", "--only", "simple-booking"], deps);

    expect(code).toBe(2);
    expect(apiCreated()).toBe(0);
    expect(api.requests).toEqual([]);
    expect(out).toEqual([]);
    expect(err[0]).toContain("--spending-cap-usd");
    expect(err[0]).toContain("--budget-usd");
  });
});

describe("The command: help and exit codes", () => {
  it("prints its usage with the cap as it behaves and the exit codes, and calls nothing", async () => {
    const { deps, out, apiCreated } = setup();

    expect(await main(["--help"], deps)).toBe(0);

    const printed = out.join(" | ");
    const prose = out.join(" ").replace(/\s+/g, " ");
    expect(printed).toContain("npm run scenarios:play -- --spending-cap-usd <dollars> [options]");
    expect(printed).toContain("checked before every model");
    expect(prose).toContain("The cap applies to this one invocation: each invocation starts from zero, and the cap does not add up across the invocations of a Run.");
    expect(printed).toContain("  --budget-usd <dollars>   Old name of --spending-cap-usd; still accepted, prints a notice.");
    expect(printed).toContain("--max-tokens <n>");
    expect(printed).toContain("Exit codes: 0 completed, 1 completed with errors, 2 usage error (nothing called), 3 stopped at the spending cap.");
    expect(apiCreated()).toBe(0);
  });
});

describe("The command: a run", () => {
  it("plays each Scenario, writes each record at once under a name with the Scenario, the model and the play, and labels it with the real model", async () => {
    const { deps, recordsDir } = setup();

    const code = await main(["--spending-cap-usd", "15", "--only", two.join(","), "--concurrency", "2"], deps);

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
    await main(["--spending-cap-usd", "15", "--only", "simple-booking"], deps);
    const requestsAfterFirst = api.requests.length;

    await main(["--spending-cap-usd", "15", "--only", "simple-booking"], deps);
    expect(api.requests.length).toBe(requestsAfterFirst);
    expect(out.join("\n")).toMatch(/skipped simple-booking play 1: its record exists/);

    await main(["--spending-cap-usd", "15", "--only", "simple-booking", "--replay"], deps);
    expect(api.requests.length).toBeGreaterThan(requestsAfterFirst);
  });

  it("judges an existing record that has no judgements yet, without playing it again", async () => {
    const { api, deps, recordsDir } = setup();
    await main(["--spending-cap-usd", "15", "--only", "simple-booking", "--no-judge"], deps);
    const file = "simple-booking.claude-opus-5-5.play-01.json";
    expect(readRecord(recordsDir, file).judgements).toBeUndefined();
    const before = api.requests.length;

    await main(["--spending-cap-usd", "15", "--only", "simple-booking"], deps);

    expect(api.requests.slice(before).every((request) => request.tools === undefined)).toBe(true);
    expect(readRecord(recordsDir, file).judgements?.answers.length).toBe(6);
  });

  it("sends --max-tokens as the max_tokens of every request the Agent, the Customer and the Judge build, and 16 000 without it", async () => {
    const given = setup();
    await main(["--spending-cap-usd", "15", "--only", "simple-booking", "--max-tokens", "4000"], given.deps);
    const roles = (requests: readonly MessageCreateParamsNonStreaming[]) =>
      requests.map((request) => (request.tools !== undefined ? "agent" : (request.output_config?.format?.schema as { required: string[] }).required.includes("finished") ? "customer" : "judge"));

    expect(roles(given.api.requests)).toEqual(["agent", "customer", "judge"]);
    expect(given.api.requests.map((request) => request.max_tokens)).toEqual([4000, 4000, 4000]);

    const without = setup();
    await main(["--spending-cap-usd", "15", "--only", "simple-booking"], without.deps);
    expect(without.api.requests.map((request) => request.max_tokens)).toEqual([16000, 16000, 16000]);
  });

  it("stops a Play at its first model call after the cap is reached: no further request, no record, not passed or failed, and exit code 3", async () => {
    // $1 per Agent call (50 000 output tokens on Claude Opus 5.5). Play 1 costs just over $1 and is finished.
    // Play 2 starts below the cap; its Agent call takes the spend past it, so its Customer call is never made.
    const api = fakeClaude({ agentOutputTokens: 50_000 });
    const { deps, out, recordsDir, reportsDir } = setup(api);

    const code = await main(["--spending-cap-usd", "1.5", "--plays", "3", "--only", "simple-booking", "--concurrency", "1"], deps);

    const printed = out.join(" | ");
    expect(code).toBe(3);
    expect(records(recordsDir)).toEqual(["simple-booking.claude-opus-5-5.play-01.json"]);
    // Play 1: Agent, Customer, Judge. Play 2: the Agent only. Play 3: nothing.
    expect(api.requests).toHaveLength(4);
    expect(printed).toMatch(/abandoned simple-booking play 2: the spending cap was reached before a call by the simulated Customer; no record written/);
    expect(printed).toContain("Stopped at the spending cap of $1.50: $2.000");
    expect(printed).toContain(" spent. 1 play finished, 1 play abandoned (no record), 1 play not started.");
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.summary.played).toBe(1);
    expect(report.errors).toEqual([]);
    expect(report.thisInvocation).toMatchObject({ played: 1, abandoned: 1, notStarted: 1, stoppedByCap: true });
    expect(report.thisInvocation.usage.usd).toBeLessThanOrEqual(report.thisInvocation.bound.cannotExceedUsd);
    const markdown = readFileSync(join(reportsDir, "claude-opus-5-5.report.md"), "utf8");
    expect(markdown).toContain("This invocation stopped at the spending cap of $1.50");
    expect(markdown).toContain("1 play finished, 1 play abandoned (no record), 1 play not started");
  });

  it("stops the Agent's own next call inside a Conversation without turning it into a Handoff: the Play is abandoned, not recorded as handed off", async () => {
    // The Agent's first call (the price list) costs $1 and reaches the cap of $1; its second call is never made.
    const api = fakeClaude({ agentOutputTokens: 50_000, agentListsServicesFirst: true });
    const { deps, out, recordsDir, reportsDir } = setup(api);

    const code = await main(["--spending-cap-usd", "1", "--only", "simple-booking", "--concurrency", "1"], deps);

    expect(code).toBe(3);
    expect(api.requests).toHaveLength(1);
    expect(records(recordsDir)).toEqual([]);
    expect(out.join(" | ")).toContain("abandoned simple-booking play 1: the spending cap was reached before a call by the Agent; no record written");
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.summary.played).toBe(0);
    expect(report.endings.handed_off).toBe(0);
    expect(report.errors).toEqual([]);
    expect(report.thisInvocation).toMatchObject({ played: 0, abandoned: 1, notStarted: 0, stoppedByCap: true });
  });

  it("with several workers, stops every one of them at its next call, keeps the records already written and says so", async () => {
    // Two at a time, $1 per Agent call, cap $2.50: plays 1 and 2 finish at about $2; plays 3 and 4 start below
    // the cap, their Agent calls take the spend to about $4, and their Customer calls are stopped. 5 and 6 never start.
    const api = fakeClaude({ agentOutputTokens: 50_000 });
    const { deps, out, recordsDir, reportsDir } = setup(api);

    const code = await main(["--spending-cap-usd", "2.5", "--plays", "6", "--only", "simple-booking", "--concurrency", "2"], deps);

    expect(code).toBe(3);
    expect(records(recordsDir)).toEqual(["simple-booking.claude-opus-5-5.play-01.json", "simple-booking.claude-opus-5-5.play-02.json"]);
    expect(api.requests).toHaveLength(8);
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.thisInvocation).toMatchObject({ played: 2, abandoned: 2, notStarted: 2, stoppedByCap: true });
    expect(report.thisInvocation.usage.usd).toBeLessThanOrEqual(report.thisInvocation.bound.cannotExceedUsd);
    expect(out.join(" | ")).toContain("2 plays finished, 2 plays abandoned (no record), 2 plays not started");
  });

  it("stays within the stated bound when every call is as large as the bound allows", async () => {
    // Every call of every role: two attempts (Claude Sonnet 5.5, then its fallback Claude Sonnet 5), each with
    // 60 000 input tokens written to the cache and 4 000 output tokens: 2 x ($0.15 + $0.04) = $0.38 a call.
    const attempt = (type: "message" | "fallback_message", model: string) => ({
      type,
      model,
      input_tokens: 0,
      output_tokens: 4_000,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 60_000,
      cache_creation: null,
    });
    const largest = usage({ input_tokens: 0, output_tokens: 4_000, iterations: [attempt("message", "claude-sonnet-5-5"), attempt("fallback_message", "claude-sonnet-5")] });
    const { deps, out, reportsDir } = setup(fakeClaude({ usage: largest }));
    const sonnet = ["--model", "claude-sonnet-5-5", "--customer-model", "claude-sonnet-5-5", "--judge-model", "claude-sonnet-5-5", "--agent-fallback"];

    const code = await main(
      ["--spending-cap-usd", "0.1", "--plays", "2", "--only", "simple-booking", "--concurrency", "2", "--max-tokens", "4000", "--max-input-tokens", "60000", ...sonnet],
      deps,
    );

    expect(code).toBe(3);
    // Both Agent calls were sent below the cap: $0.76 spent. The bound: $0.10 + 2 x $0.38 = $0.86.
    expect(out.join(" | ")).toContain("the total cannot exceed $0.86");
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-sonnet-5-5.report.json"), "utf8"));
    expect(report.thisInvocation.usage.usd).toBeCloseTo(0.76, 10);
    expect(report.thisInvocation.usage.usd).toBeGreaterThan(0.1);
    expect(report.thisInvocation.usage.usd).toBeLessThanOrEqual(report.thisInvocation.bound.cannotExceedUsd);
    expect(report.thisInvocation.bound.cannotExceedUsd).toBeCloseTo(0.86, 10);
  });

  it("makes no call that may send more than the input allowance: that Play is an error, not a result, and the Run goes on (exit code 1)", async () => {
    // The Agent's instructions and Tools alone are several thousand bytes, so its first request is never sent.
    const { api, deps, out, recordsDir, reportsDir } = setup();

    const code = await main(["--spending-cap-usd", "15", "--only", "simple-booking", "--max-input-tokens", "2000"], deps);

    expect(code).toBe(1);
    expect(api.requests).toEqual([]);
    expect(records(recordsDir)).toEqual([]);
    expect(out.join(" | ")).toContain("error simple-booking play 1: a call by the Agent may send more than the input allowance of 2000 tokens");
    const report = JSON.parse(readFileSync(join(reportsDir, "claude-opus-5-5.report.json"), "utf8"));
    expect(report.errors).toEqual([expect.objectContaining({ scenarioId: "simple-booking", role: "agent", kind: "input_allowance" })]);
    expect(report.thisInvocation.stoppedByCap).toBe(false);
  });

  it("reports a play that failed because of the harness as an error, writes no record for it, and does not count it as a failed Scenario", async () => {
    const { deps, out, recordsDir, reportsDir } = setup(fakeClaude({ failingScenarios: ["emergency"] }));

    const code = await main(["--spending-cap-usd", "15", "--only", two.join(",")], deps);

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

    await main(["--spending-cap-usd", "15", "--only", two.join(",")], deps);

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
    // Both plays fail with this fake: 0 of 2, given as a count only.
    expect(report).not.toHaveProperty("passRateInterval");
    const markdown = readFileSync(join(reportsDir, "claude-opus-5-5.report.md"), "utf8");
    expect(markdown).toContain("\n0 of 2 plays passed.\n");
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

    await main(["--spending-cap-usd", "15", "--only", "simple-booking"], deps);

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
      await main(["--spending-cap-usd", "15", "--only", "simple-booking"], deps);
      const written = [...records(recordsDir).map((file) => readFileSync(join(recordsDir, file), "utf8")), ...records(reportsDir).map((file) => readFileSync(join(reportsDir, file), "utf8"))];
      expect([...out, ...err, ...written].join("\n")).not.toContain("placeholder-key-for-this-test-only");
    } finally {
      if (previous === undefined) delete process.env["ANTHROPIC_API_KEY"];
      else process.env["ANTHROPIC_API_KEY"] = previous;
    }
  });
});

describe("The command: the ledger", () => {
  // Every Play costs $1.25: the Agent's call $1 (50 000 output tokens on Claude Opus 5.5 at $20 a
  // million), the simulated Customer's call nothing, the Judge's call $0.25 (12 500 output tokens).
  const pricedUsage = {
    agent: usage({ input_tokens: 0, output_tokens: 50_000 }),
    customer: usage({ input_tokens: 0, output_tokens: 0 }),
    judge: usage({ input_tokens: 0, output_tokens: 12_500 }),
  };
  const priced = () => fakeClaude({ usageByRole: pricedUsage });
  const ledgerRun = ["--spending-cap-usd", "15", "--only", "simple-booking", "--concurrency", "1"];
  const spent = (calls: number, outputTokens: number, usd: number) => ({ calls, inputTokens: 0, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0, usd });
  /** The ledger entry of an Invocation that has played `plays` priced Plays, all judged, in `durationMs`. */
  const entry = (plays: number, durationMs = 0) => ({
    date: "2026-11-24",
    durationMs,
    usd: 1.25 * plays,
    played: plays,
    plays,
    judged: plays,
    byRole: { agent: spent(plays, 50_000 * plays, plays), customer: spent(plays, 0, 0), judge: spent(plays, 12_500 * plays, 0.25 * plays) },
    byModel: { "claude-opus-5-5": spent(2 * plays, 62_500 * plays, 1.25 * plays), "claude-haiku-5-5": spent(plays, 0, 0) },
  });
  const ledgerFile = (reportsDir: string) => join(reportsDir, "claude-opus-5-5.ledger.json");
  /** The ledger as the file holds it now; undefined when there is no file yet. */
  const ledgerNow = (reportsDir: string): unknown => (existsSync(ledgerFile(reportsDir)) ? JSON.parse(readFileSync(ledgerFile(reportsDir), "utf8")) : undefined);

  it("leaves the same finished ledger and report as playing every Scenario first and writing the report after", async () => {
    // Two Invocations: the first plays 2 Plays; the second, asked for 3, skips those two and plays the third.
    const cli = setup(priced());
    const reference = setup(priced());
    for (const plays of ["2", "3"]) {
      expect(await main([...ledgerRun, "--plays", plays], cli.deps)).toBe(0);
      const settings = parseArguments([...ledgerRun, "--plays", plays]);
      const result = await runScenarios({ ...settings, api: reference.api, setup: demoCompany, recordsDir: reference.recordsDir, out: () => {}, clock: () => 1_000 });
      writeReport({ reportsDir: reference.reportsDir, recordsDir: reference.recordsDir, settings, result, date: "2026-11-24" });
    }

    expect(ledgerNow(cli.reportsDir)).toEqual([entry(2), entry(1)]);
    const read = (folder: string, file: string) => readFileSync(join(folder, file), "utf8");
    expect(ledgerNow(cli.reportsDir)).toEqual(ledgerNow(reference.reportsDir));
    expect(JSON.parse(read(cli.reportsDir, "claude-opus-5-5.report.json"))).toEqual(JSON.parse(read(reference.reportsDir, "claude-opus-5-5.report.json")));
    expect(read(cli.reportsDir, "claude-opus-5-5.report.md")).toBe(read(reference.reportsDir, "claude-opus-5-5.report.md"));
  });

  /**
   * Wraps a fake. Before each request it calls `before` with the request's number (from 0); from
   * request `stallFrom` on, a request never answers, as when the process is killed during that call.
   * `stalled` resolves when the first such request is made.
   */
  function stalling(inner: FakeMessagesApi, stallFrom: number, before: (index: number, params: MessageCreateParamsNonStreaming) => void = () => {}) {
    let reached = () => {};
    const stalled = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let made = 0;
    const api: FakeMessagesApi = {
      requests: inner.requests,
      create(params) {
        const index = made++;
        before(index, params);
        if (index < stallFrom) return inner.create(params);
        reached();
        return new Promise(() => {});
      },
    };
    return { api, stalled };
  }

  it("updates this Invocation's entry after every finished Play, so an Invocation stopped in its third Play leaves an entry for exactly the first two", async () => {
    // One Play at a time, three requests a Play (the Agent, the Customer, the Judge), a minute per request.
    let now = 0;
    const seenAtAgentCalls: unknown[] = [];
    const given = setup();
    const { api, stalled } = stalling(priced(), 6, (_, params) => {
      if (params.tools !== undefined) seenAtAgentCalls.push(ledgerNow(given.reportsDir));
      now += 60_000;
    });

    void main([...ledgerRun, "--plays", "3"], { ...given.deps, createApi: () => api, clock: () => now });
    await stalled;

    // At the first Play's Agent call there is no ledger yet; at the second, the first Play is in it;
    // at the third, which never answers, the first two: what the stopped Invocation leaves behind.
    expect(seenAtAgentCalls).toEqual([undefined, [entry(1, 180_000)], [entry(2, 360_000)]]);
  });

  it("puts this Invocation's entry after the earlier ones and never rewrites them, during the Invocation or at its end", async () => {
    // An earlier entry as ledgers before 2026-11-24 kept it, without a breakdown.
    const earlier = { date: "2026-11-23", durationMs: 500, usd: 0.5, played: 1 };
    const seenAtAgentCalls: unknown[] = [];
    const given = setup();
    mkdirSync(given.reportsDir);
    writeFileSync(ledgerFile(given.reportsDir), JSON.stringify([earlier]), "utf8");
    const { api } = stalling(priced(), Number.POSITIVE_INFINITY, (_, params) => {
      if (params.tools !== undefined) seenAtAgentCalls.push(ledgerNow(given.reportsDir));
    });

    expect(await main([...ledgerRun, "--plays", "2"], { ...given.deps, createApi: () => api })).toBe(0);

    expect(seenAtAgentCalls).toEqual([[earlier], [earlier, entry(1)]]);
    expect(ledgerNow(given.reportsDir)).toEqual([earlier, entry(2)]);
  });

  it("counts the spend of a Play that ended in an error in the entry, as soon as that Play ends", async () => {
    // The first Play's Agent call costs $1, then its Customer call fails; the second Play is stopped in its Agent call.
    const given = setup();
    let seenAtSecondPlay: unknown;
    const { api, stalled } = stalling(
      respondingApi((params, index) => (index === 1 ? new Error("socket closed") : message([thinking("sig"), text("Köszönöm, viszontlátásra.")], { model: params.model, usage: pricedUsage.agent }))),
      2,
      (index) => {
        if (index === 2) seenAtSecondPlay = ledgerNow(given.reportsDir);
      },
    );

    void main([...ledgerRun, "--plays", "2"], { ...given.deps, createApi: () => api });
    await stalled;

    expect(seenAtSecondPlay).toEqual([
      expect.objectContaining({ usd: 1, played: 0, plays: 0, judged: 0, byRole: expect.objectContaining({ agent: spent(1, 50_000, 1) }) }),
    ]);
  });

  it("stops before any model call when the ledger cannot be read, and leaves the file as it was", async () => {
    const given = setup();
    mkdirSync(given.reportsDir);
    writeFileSync(ledgerFile(given.reportsDir), "[{ cut off", "utf8");

    await expect(main(ledgerRun, given.deps)).rejects.toThrow(SyntaxError);

    expect(given.api.requests).toEqual([]);
    expect(readFileSync(ledgerFile(given.reportsDir), "utf8")).toBe("[{ cut off");
  });
});

