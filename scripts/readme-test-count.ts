// Finds the README's test-count claims and compares them with a measured Vitest run.
// Pure: no file system, no process; the CLI in check-readme.ts does the I/O.

export interface TestCountClaim {
  /** 1-based line number in the README. */
  line: number;
  /** The matched text, e.g. "# 972 tests". */
  text: string;
  count: number;
}

// One alternative per wording the README uses; each captures the number in its own group.
// The Hungarian one has no end boundary so inflected forms ("tesztet") still count.
const CLAIM_PATTERN = /#\s*(\d+)\s+tests\b|\b(\d+)\s+automated\s+tests\b|\b(\d+)\s+automatikus\s+teszt/g;

export function findTestCountClaims(readme: string): TestCountClaim[] {
  const claims: TestCountClaim[] = [];
  readme.split(/\r?\n/).forEach((lineText, index) => {
    for (const match of lineText.matchAll(CLAIM_PATTERN)) {
      const digits = match.slice(1).find((group) => group !== undefined);
      claims.push({ line: index + 1, text: match[0], count: Number(digits) });
    }
  });
  return claims;
}

/** The fields of a Vitest JSON report this check reads. */
export interface MeasuredRun {
  numTotalTests: number;
  numFailedTests: number;
  success: boolean;
}

/** Reads the fields this check needs from the text of a Vitest JSON report; throws on anything else. */
export function parseVitestReport(text: string): MeasuredRun {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("the Vitest report is not valid JSON");
  }
  if (typeof value !== "object" || value === null) throw new Error("the Vitest report is not a JSON object");
  const report = value as Record<string, unknown>;
  const { numTotalTests, numFailedTests, success } = report;
  if (typeof numTotalTests !== "number") throw new Error("the Vitest report has no numeric numTotalTests");
  if (typeof numFailedTests !== "number") throw new Error("the Vitest report has no numeric numFailedTests");
  if (typeof success !== "boolean") throw new Error("the Vitest report has no boolean success");
  return { numTotalTests, numFailedTests, success };
}

export type ReadmeProblem =
  | { kind: "mismatch"; line: number; text: string; claimed: number; measured: number }
  | { kind: "no-claims" }
  | { kind: "run-failed"; failedTests: number; success: boolean };

export type ReadmeCheck =
  | { ok: true; measured: number; claimCount: number }
  | { ok: false; problems: ReadmeProblem[] };

export function checkReadmeTestCount(readme: string, run: MeasuredRun): ReadmeCheck {
  const claims = findTestCountClaims(readme);
  const problems: ReadmeProblem[] = [];
  // A failing run's total is not a number the README may publish.
  if (run.numFailedTests > 0 || !run.success) {
    problems.push({ kind: "run-failed", failedTests: run.numFailedTests, success: run.success });
  }
  for (const claim of claims) {
    if (claim.count === run.numTotalTests) continue;
    problems.push({ kind: "mismatch", line: claim.line, text: claim.text, claimed: claim.count, measured: run.numTotalTests });
  }
  if (claims.length === 0) problems.push({ kind: "no-claims" });
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, measured: run.numTotalTests, claimCount: claims.length };
}

/** The lines the CLI prints: one verdict line, then one indented line per problem. */
export function formatVerdict(check: ReadmeCheck): string[] {
  if (check.ok) return [`README CHECK: OK (${check.measured} tests, ${check.claimCount} claims)`];
  return ["README CHECK: FAILED", ...check.problems.map((problem) => `  ${describeProblem(problem)}`)];
}

function describeProblem(problem: ReadmeProblem): string {
  switch (problem.kind) {
    case "run-failed":
      return `the measured run did not pass: ${problem.failedTests} failed tests, success: ${problem.success}`;
    case "mismatch":
      return `README line ${problem.line} says "${problem.text}" (${problem.claimed}), measured ${problem.measured}`;
    case "no-claims":
      return "no test-count claim found in the README; the claim patterns may have drifted";
  }
}
