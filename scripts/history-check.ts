// Scans the whole git history of a repository for what must not become public: email addresses,
// paths into a user folder and key patterns. The CLI in check-history.ts is a thin shell over it.
//
// This file is scanned by itself when the check runs on this repository, so no pattern below is
// written as a literal the check would report. It holds no personal data.

import { spawnSync } from "node:child_process";

export type FindingKind =
  | "email"
  | "user-folder path"
  | "key (sk-ant-)"
  | "key (ghp_)"
  | "key (github_pat_)"
  | "key (AKIA)"
  | "private-key header";

export interface HistoryFinding {
  /** The commit, abbreviated to 12 characters. */
  commit: string;
  /** The file path, or "(commit message)" / "(author and committer)" for the commit itself. */
  file: string;
  kind: FindingKind;
  /** What the report shows: the match itself, or for a key only its prefix and length. */
  shown: string;
}

/**
 * One finding allowed by name (the list is in history-exceptions.ts). It matches only when the
 * commit, file, kind and value are all exactly the same; nothing broader can be allowed this way.
 */
export interface FindingException {
  /** The full 40-character commit hash; a 12-character prefix does not match. */
  commit: string;
  file: string;
  kind: FindingKind;
  /** The value as found, letter case included. */
  value: string;
  reason: string;
}

export interface AllowedFinding extends HistoryFinding {
  reason: string;
}

export interface HistoryCheck {
  commitsExamined: number;
  /** The findings that decide the verdict: those no named exception allows. */
  findings: HistoryFinding[];
  /** Findings a named exception allows; they are listed in every report but do not fail it. */
  allowed: AllowedFinding[];
  /** Named exceptions that matched no finding. */
  staleExceptions: FindingException[];
  /** Why the history could not be read, when it could not. */
  error?: string;
}

// A user-folder path. The name must start with a letter, digit or underscore, so placeholders such
// as <name>, %USERNAME% or $HOME are not reported. The three forms are alternatives of one pattern,
// so a Windows path is reported once, not again for its "/Users/<name>/" part.
const NAME = /[A-Za-z0-9_][^\s\\/"'<>|*?:;,()[\]{}`$%]*/.source;
const USER_FOLDER = new RegExp(
  [
    // A drive letter, Users in any letter case and a name, with either slash, single or doubled.
    /(?<![A-Za-z0-9])[A-Za-z]:[\\/]+[Uu][Ss][Ee][Rr][Ss][\\/]+/.source + NAME,
    // Git Bash's form of a drive: /c/Users/<name>.
    /(?<![\w.:-])\/[A-Za-z]\/Users\//.source + NAME,
    // macOS /Users/<name>/ and Linux /home/<name>/, not inside a longer path or a web address.
    /(?<![\w.:-])\/(?:Users|home)\//.source + NAME + "/",
  ].join("|"),
  "g",
);

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

interface KeyPattern {
  kind: FindingKind;
  prefix: string;
  pattern: RegExp;
}

// Each prefix is split so this file never holds it next to a key-like tail. The tails ask for at
// least 20 characters (a real key is longer), so prose that names a prefix is not reported.
function keyPattern(kind: FindingKind, prefix: string, tail: string): KeyPattern {
  return { kind, prefix, pattern: new RegExp(`(?<![A-Za-z0-9_-])${prefix}${tail}`, "g") };
}

const KEYS: KeyPattern[] = [
  keyPattern("key (sk-ant-)", "sk-" + "ant-", "[A-Za-z0-9_-]{20,}"),
  keyPattern("key (ghp_)", "gh" + "p_", "[A-Za-z0-9]{20,}"),
  keyPattern("key (github_pat_)", "github" + "_pat_", "[A-Za-z0-9_]{20,}"),
  keyPattern("key (AKIA)", "AK" + "IA", "[0-9A-Z]{16}(?![0-9A-Za-z])"),
];

// The header line of a PEM private key, of any type (RSA, EC, OPENSSH, ENCRYPTED, ...).
const PRIVATE_KEY_HEADER = /-{5}BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-{5}/g;

// Reserved for examples (RFC 2606), with their subdomains.
const EXAMPLE_DOMAINS = ["example.com", "example.org", "example.net"];

/** Addresses allowed by name, each with the date it was allowed and why. */
const NAMED_EXCEPTIONS = [
  {
    address: "a@b.hu",
    allowed: "2026-11-29",
    reason: "a made-up test address in the MCP start-up tests; the tests now use example.com, and it stays allowed only because it is in the history",
  },
];

function isAllowedEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  // GitHub's noreply form: <id>+<login> or <login>, where a login is letters, digits and hyphens.
  if (domain === "users.noreply.github.com") return /^(?:\d+\+)?[A-Za-z0-9-]+$/.test(local);
  // GitHub's own address on commits made on the website, such as a merge (the Owner's decision of 2026-12-01).
  if (domain === "github.com") return local.toLowerCase() === "noreply";
  if (domain === "anthropic.com") return local.toLowerCase() === "noreply";
  if (EXAMPLE_DOMAINS.some((example) => domain === example || domain.endsWith(`.${example}`))) return true;
  return NAMED_EXCEPTIONS.some((exception) => exception.address === email.toLowerCase());
}

interface Match {
  kind: FindingKind;
  value: string;
  shown: string;
}

function scanText(text: string): Match[] {
  const matches: Match[] = [];
  for (const match of text.matchAll(EMAIL)) {
    if (!isAllowedEmail(match[0])) matches.push({ kind: "email", value: match[0], shown: match[0] });
  }
  for (const match of text.matchAll(USER_FOLDER)) matches.push({ kind: "user-folder path", value: match[0], shown: match[0] });
  for (const key of KEYS) {
    for (const match of text.matchAll(key.pattern)) {
      matches.push({ kind: key.kind, value: match[0], shown: `${key.prefix}**** (${match[0].length} characters)` });
    }
  }
  // The header names only the key's type, so it is shown; the key itself follows on other lines.
  for (const match of text.matchAll(PRIVATE_KEY_HEADER)) matches.push({ kind: "private-key header", value: match[0], shown: match[0] });
  return matches;
}

// Each commit starts with a line that begins with a NUL character (git's %x00), which no commit
// message or diff line can hold, followed by the full hash, the author and committer lines and
// the message; then git prints the patch.
const FORMAT = "--format=%x00%H%n%an <%ae>%n%cn <%ce>%n%B";

function readLog(repo: string): string {
  const run = spawnSync(
    "git",
    [
      "-C",
      repo,
      "-c",
      "core.quotePath=false",
      "log",
      "--all",
      "-p",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-show-signature",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      // A merge's patch against git's own re-merge of its parents: what the merge itself added.
      "--diff-merges=remerge",
      FORMAT,
    ],
    { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 },
  );
  if (run.error) throw new Error(`could not start git: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`git log failed: ${run.stderr.trim()}`);
  return run.stdout;
}

const AUTHOR_AND_COMMITTER = "(author and committer)";
const COMMIT_MESSAGE = "(commit message)";

/**
 * Reads `git log --all -p` of the repository, with every branch, tag and stash, and reports each
 * finding once per commit, file and value. It scans the author and committer lines, the message,
 * each changed file's path and the lines each commit added: every line that ever existed in a file
 * was added by some commit of the history, so removed and context lines would only repeat them.
 * A finding that one of `exceptions` names exactly goes to `allowed` instead of `findings`.
 */
export function checkHistory(repo: string, exceptions: readonly FindingException[] = []): HistoryCheck {
  let log: string;
  try {
    log = readLog(repo);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { commitsExamined: 0, findings: [], allowed: [], staleExceptions: [], error: message };
  }

  const findings: HistoryFinding[] = [];
  const allowed: AllowedFinding[] = [];
  const usedExceptions = new Set<FindingException>();
  const seen = new Set<string>();
  let commitsExamined = 0;
  let commit = "";
  let file = "";
  // Where the current line is: the commit's header lines, its message, a file's diff header, or a hunk.
  let section: "header" | "message" | "file header" | "hunk" = "header";
  let headerLinesLeft = 0;

  const scan = (text: string): void => {
    for (const match of scanText(text)) {
      const findingId = [commit, file, match.kind, match.value].join(" ");
      if (seen.has(findingId)) continue;
      seen.add(findingId);
      const finding = { commit: commit.slice(0, 12), file, kind: match.kind, shown: match.shown };
      const exception = exceptions.find(
        (entry) => entry.commit === commit && entry.file === file && entry.kind === match.kind && entry.value === match.value,
      );
      if (exception === undefined) {
        findings.push(finding);
      } else {
        usedExceptions.add(exception);
        allowed.push({ ...finding, reason: exception.reason });
      }
    }
  };

  for (const rawLine of log.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line.charCodeAt(0) === 0) {
      commitsExamined += 1;
      commit = line.slice(1);
      file = AUTHOR_AND_COMMITTER;
      section = "header";
      headerLinesLeft = 2;
      continue;
    }
    if (line.startsWith("diff --git ")) {
      file = pathFromDiffHeader(line);
      section = "file header";
      scan(file);
      continue;
    }
    switch (section) {
      case "header":
        scan(line);
        headerLinesLeft -= 1;
        if (headerLinesLeft === 0) {
          section = "message";
          file = COMMIT_MESSAGE;
        }
        break;
      case "message":
        scan(line);
        break;
      case "file header":
        if (line.startsWith("@@")) section = "hunk";
        break;
      case "hunk":
        if (line.startsWith("+")) scan(line.slice(1));
        break;
    }
  }

  const staleExceptions = exceptions.filter((exception) => !usedExceptions.has(exception));
  return { commitsExamined, findings, allowed, staleExceptions };
}

/** The new path from a "diff --git a/<old> b/<new>" line. */
function pathFromDiffHeader(line: string): string {
  const paths = line.slice("diff --git a/".length);
  // When the path did not change, the line is "<path> b/<path>", so its length gives the split.
  const half = (paths.length - " b/".length) / 2;
  if (Number.isInteger(half) && paths.slice(half, half + 3) === " b/" && paths.slice(0, half) === paths.slice(half + 3)) {
    return paths.slice(0, half);
  }
  const split = paths.lastIndexOf(" b/");
  return split === -1 ? paths : paths.slice(split + 3);
}

/** Passed only when the history was read, held at least one commit and gave no finding. */
export function historyPassed(check: HistoryCheck): boolean {
  return check.error === undefined && check.commitsExamined > 0 && check.findings.length === 0;
}

/**
 * The lines the CLI prints: a summary, one line per finding, the findings allowed by named
 * exception with their reasons, a warning per exception that matched nothing, and PASSED or FAILED
 * on its own last line.
 */
export function formatHistoryReport(check: HistoryCheck): string[] {
  const itemLine = (commit: string, file: string, kind: FindingKind, shown: string) => `${commit.slice(0, 12)}  ${file}  ${kind}: ${shown}`;
  const lines = [`HISTORY CHECK: commits examined: ${check.commitsExamined}, findings: ${check.findings.length}`];
  if (check.error !== undefined) lines.push(`  error: ${check.error}`);
  else if (check.commitsExamined === 0) lines.push("  no commits were examined");
  for (const finding of check.findings) lines.push(`  ${itemLine(finding.commit, finding.file, finding.kind, finding.shown)}`);
  if (check.allowed.length > 0) {
    lines.push(`  allowed by named exception: ${check.allowed.length}`);
    for (const finding of check.allowed) lines.push(`    ${itemLine(finding.commit, finding.file, finding.kind, finding.shown)}`);
    for (const reason of new Set(check.allowed.map((finding) => finding.reason))) lines.push(`    reason: ${reason}`);
  }
  // A stale exception only warns: it allows nothing, so it cannot hide a finding.
  for (const exception of check.staleExceptions) {
    lines.push(`  warning: named exception matched nothing (stale): ${itemLine(exception.commit, exception.file, exception.kind, exception.value)}`);
  }
  lines.push(historyPassed(check) ? "PASSED" : "FAILED");
  return lines;
}
