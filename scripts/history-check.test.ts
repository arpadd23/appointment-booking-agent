import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkHistory, formatHistoryReport } from "./history-check";

// This file is tracked, so the history check scans it too. Every planted value is put together at
// run time, so the source text itself never matches what the check looks for.
const scriptsFolder = fileURLToPath(new URL(".", import.meta.url));
const AT = "@";
const BACKSLASH = String.fromCharCode(92);
const plantedEmail = ["planted.person", "fakemail.hu"].join(AT);
const plantedUserPath = ["C:", "Users", "planted-user", "notes.txt"].join("/");
const plantedGitHubToken = "gh" + "p_" + "Fake0Token0For0The0Counter0Test0123";

// Temporary repositories live in the OS temp folder and are removed after each test. Git reads
// neither the machine's global nor its system config, so nothing depends on this computer's setup.
const temporaryFolders: string[] = [];
afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function git(repo: string, args: string[]): string {
  const emptyFile = join(dirname(repo), "empty");
  const settings = [
    "user.name=History Test",
    `user.email=history-test${AT}example.com`,
    "commit.gpgsign=false",
    `core.excludesFile=${emptyFile}`,
    `core.hooksPath=${join(dirname(repo), "no-hooks")}`,
  ];
  const run = spawnSync("git", ["-C", repo, ...settings.flatMap((setting) => ["-c", setting]), ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: emptyFile },
  });
  if (run.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${run.stderr}${run.stdout}`);
  return run.stdout.trim();
}

/** A new git repository with one commit per entry; each commit writes the given files. */
function makeRepository(commits: Record<string, string>[]): string {
  const folder = mkdtempSync(join(tmpdir(), "history-check-"));
  temporaryFolders.push(folder);
  writeFileSync(join(folder, "empty"), "");
  const repo = join(folder, "repo");
  mkdirSync(repo);
  git(repo, ["init", "--quiet", "--initial-branch=main"]);
  commits.forEach((files, index) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    }
    git(repo, ["add", "--all"]);
    git(repo, ["commit", "--quiet", "--message", `Commit ${index + 1}`]);
  });
  return repo;
}

describe("checkHistory on a temporary git repository", () => {
  it("fails on a planted email, a user-folder path and a fake ghp_ key, and names all three", () => {
    const repo = makeRepository([
      { "README.md": "# Planted\n" },
      { "notes/contact.md": `Write to ${plantedEmail} for details.\n`, "config.json": `{ "home": "${plantedUserPath}" }\n` },
      { "scripts/deploy.sh": `TOKEN=${plantedGitHubToken}\n` },
    ]);

    const lines = formatHistoryReport(checkHistory(repo));
    const report = lines.join("\n");

    expect(lines.at(-1)).toBe("FAILED");
    expect(report).toMatch(/notes\/contact\.md.*email/);
    expect(report).toContain(plantedEmail);
    expect(report).toMatch(/config\.json.*user-folder path/);
    expect(report).toMatch(/scripts\/deploy\.sh.*key \(ghp_\)/);
    const keyCommit = git(repo, ["rev-parse", "--short=12", "HEAD"]);
    expect(lines.find((line) => line.includes("scripts/deploy.sh"))).toContain(keyCommit);
  });

  it("fails on a repository without commits, because a check that saw nothing is not clean", () => {
    const lines = formatHistoryReport(checkHistory(makeRepository([])));
    expect(lines).toContain("  no commits were examined");
    expect(lines.at(-1)).toBe("FAILED");
  });

  it("passes a clean repository and says how many commits it examined", () => {
    const repo = makeRepository([{ "README.md": "# Clean\n" }, { "src/index.ts": "export const answer = 42;\n" }]);
    expect(formatHistoryReport(checkHistory(repo))).toEqual(["HISTORY CHECK: commits examined: 2, findings: 0", "PASSED"]);
  });

  it("allows the GitHub noreply forms, the Anthropic noreply address, example domains in any case and the one named exception", () => {
    const allowed = [
      ["12345678+some-name", "users.noreply.github.com"],
      ["some-name", "users.noreply.github.com"],
      ["noreply", "anthropic.com"],
      ["anna", "example.com"],
      ["Bela", "EXAMPLE.ORG"],
      ["cecil", "Mail.Example.Net"],
      ["a", "b.hu"],
    ].map((parts) => parts.join(AT));
    const repo = makeRepository([{ "allowed.md": `${allowed.join("\n")}\n` }]);
    expect(formatHistoryReport(checkHistory(repo)).at(-1)).toBe("PASSED");
  });

  it("reports addresses that only look like an allowed one", () => {
    const nearMisses = [
      ["someone", "noreply.github.com"],
      ["some.name", "users.noreply.github.com"],
      ["support", "anthropic.com"],
      ["anna", "example.com.hu"],
      ["anna", "myexample.com"],
      ["ab", "b.hu"],
    ].map((parts) => parts.join(AT));
    const repo = makeRepository([{ "near.md": `${nearMisses.join("\n")}\n` }]);
    const report = formatHistoryReport(checkHistory(repo));
    for (const address of nearMisses) expect(report).toContainEqual(expect.stringContaining(`email: ${address}`));
    expect(report.at(-1)).toBe("FAILED");
  });

  it("reports user-folder paths in both slash directions and on every system", () => {
    const paths = [
      ["C:", "Users", "planted-one", "file.txt"].join(BACKSLASH),
      ["D:", "", "users", "", "planted-two", "data.json"].join(BACKSLASH),
      ["e:", "USERS", "planted-three"].join("/"),
      ["", "c", "Users", "planted-four", "repo"].join("/"),
      ["", "Users", "planted-five", "Documents"].join("/"),
      ["", "home", "planted-six", ".config"].join("/"),
    ];
    const repo = makeRepository([{ "paths.txt": `${paths.join("\n")}\n` }]);
    const findings = formatHistoryReport(checkHistory(repo)).filter((line) => line.includes("user-folder path"));
    expect(findings).toHaveLength(6);
    ["one", "two", "three", "four", "five", "six"].forEach((name, index) => expect(findings[index]).toContain(`planted-${name}`));
  });

  it("does not report placeholders or web addresses that merely contain a users or home segment", () => {
    const lines = [
      ["C:", "Users", "<name>", "file.txt"].join("/"),
      ["C:", "Users", "%USERNAME%", "file.txt"].join(BACKSLASH),
      ["", "home", "$USER", ""].join("/"),
      ["https:", "", "api.github.com", "users", "someone"].join("/"),
      ["https:", "", "site.example.com", "home", "about", ""].join("/"),
      ["", "srv", "app", "home", "index", ""].join("/"),
    ];
    const repo = makeRepository([{ "fine.txt": `${lines.join("\n")}\n` }]);
    expect(formatHistoryReport(checkHistory(repo))).toEqual(["HISTORY CHECK: commits examined: 1, findings: 0", "PASSED"]);
  });

  it("reports every key pattern with the value masked, never printed in full", () => {
    const dashes = "-".repeat(5);
    const keys = {
      "key (sk-ant-)": "sk-" + "ant-" + "api03-FakeKeyForTheCounterTest0123456789",
      "key (ghp_)": plantedGitHubToken,
      "key (github_pat_)": "github" + "_pat_" + "11FAKE0TOKEN0FOR0THE0COUNTER0TEST",
      "key (AKIA)": "AK" + "IA" + "FAKE0COUNTER0TST",
    };
    const privateKeyHeader = `${dashes}BEGIN OPENSSH PRIVATE KEY${dashes}`;
    const repo = makeRepository([{ "secrets.env": `${Object.values(keys).join("\n")}\n${privateKeyHeader}\nAAAAB3NzaC1yc2E\n` }]);

    const report = formatHistoryReport(checkHistory(repo));

    for (const [kind, value] of Object.entries(keys)) {
      const line = report.find((reportLine) => reportLine.includes(`${kind}:`));
      expect(line, kind).toBeDefined();
      expect(line).toContain(`(${value.length} characters)`);
      expect(report.join("\n")).not.toContain(value.slice(-12));
    }
    expect(report).toContainEqual(expect.stringContaining("secrets.env  private-key header"));
    expect(report.at(-1)).toBe("FAILED");
  });

  it("sees content that only a merge commit adds, and the commits of every branch", () => {
    const repo = makeRepository([{ "README.md": "# Merge\n" }]);
    git(repo, ["checkout", "--quiet", "-b", "side"]);
    writeFileSync(join(repo, "side.md"), `Side branch: ${["side.person", "fakemail.hu"].join(AT)}\n`);
    git(repo, ["add", "--all"]);
    git(repo, ["commit", "--quiet", "--message", "Side"]);
    git(repo, ["checkout", "--quiet", "main"]);
    writeFileSync(join(repo, "main.md"), "Main branch\n");
    git(repo, ["add", "--all"]);
    git(repo, ["commit", "--quiet", "--message", "Main"]);
    git(repo, ["merge", "--quiet", "--no-ff", "--no-commit", "side"]);
    writeFileSync(join(repo, "merge-only.md"), `${plantedEmail}\n`);
    git(repo, ["add", "--all"]);
    git(repo, ["commit", "--quiet", "--message", "Merge side"]);
    git(repo, ["checkout", "--quiet", "-b", "unmerged", "HEAD~2"]);
    writeFileSync(join(repo, "unmerged.md"), `${["other.person", "fakemail.hu"].join(AT)}\n`);
    git(repo, ["add", "--all"]);
    git(repo, ["commit", "--quiet", "--message", "Unmerged"]);
    git(repo, ["checkout", "--quiet", "main"]);

    const report = formatHistoryReport(checkHistory(repo));

    expect(report[0]).toBe("HISTORY CHECK: commits examined: 5, findings: 3");
    expect(report).toContainEqual(expect.stringContaining("merge-only.md  email"));
    expect(report).toContainEqual(expect.stringContaining("side.md  email"));
    expect(report).toContainEqual(expect.stringContaining("unmerged.md  email"));
  });

  it("reads the author and committer addresses and the commit message, not only the files", () => {
    const repo = makeRepository([{ "README.md": "# Metadata\n" }]);
    writeFileSync(join(repo, "CHANGELOG.md"), "Changes\n");
    git(repo, ["add", "--all"]);
    const message = `Fix the booking\n\nReported-by: ${["reporter", "fakemail.hu"].join(AT)}`;
    git(repo, ["-c", `user.email=${plantedEmail}`, "commit", "--quiet", "--message", message]);

    const report = formatHistoryReport(checkHistory(repo));

    expect(report).toContainEqual(expect.stringContaining(`(author and committer)  email: ${plantedEmail}`));
    expect(report).toContainEqual(expect.stringContaining(`(commit message)  email: reporter${AT}fakemail.hu`));
    expect(report).not.toContainEqual(expect.stringContaining("CHANGELOG.md"));
  });

  it("passes its own tracked source files, which this repository's history holds", () => {
    const ownFiles = ["history-check.ts", "history-check.test.ts", "check-history.ts"];
    const repo = makeRepository([Object.fromEntries(ownFiles.map((name) => [`scripts/${name}`, readFileSync(join(scriptsFolder, name), "utf8")]))]);
    expect(formatHistoryReport(checkHistory(repo))).toEqual(["HISTORY CHECK: commits examined: 1, findings: 0", "PASSED"]);
  });

  it("the npm script prints the report and exits non-zero on FAILED and zero on PASSED", () => {
    const runCli = (repo: string) =>
      spawnSync(process.execPath, ["--import", "tsx", join(scriptsFolder, "check-history.ts"), "--repo", repo], { encoding: "utf8" });
    const failed = runCli(makeRepository([]));
    expect(failed.stdout.trim().split(/\r?\n/).at(-1)).toBe("FAILED");
    expect(failed.status).not.toBe(0);
    const passed = runCli(makeRepository([{ "README.md": "# Clean\n" }]));
    expect(passed.stdout.trim().split(/\r?\n/).at(-1)).toBe("PASSED");
    expect(passed.status).toBe(0);
  }, 30_000);

  it("fails with git's reason when the repository cannot be read", () => {
    const folder = mkdtempSync(join(tmpdir(), "history-check-"));
    temporaryFolders.push(folder);
    const lines = formatHistoryReport(checkHistory(join(folder, "missing")));
    expect(lines.join("\n")).toMatch(/error: git log failed: .*missing/);
    expect(lines.at(-1)).toBe("FAILED");
  });
});
