import { describe, expect, it } from "vitest";
import { checkReadmeTestCount, findTestCountClaims, formatVerdict, parseVitestReport } from "./readme-test-count";

const README = [
  "# Booking agent",
  "npm test            # 972 tests",
  "Never-events 1 to 4 each have tests that fail; 44/44 Scenarios passed.",
  "- 972 automated tests pass, covering the Front desk rules.",
  "megépítve és tesztelve (972 automatikus teszt), a mérés még hátravan.",
].join("\n");

const passingRun = { numTotalTests: 972, numFailedTests: 0, success: true };

describe("findTestCountClaims", () => {
  it("finds a '# N tests' comment and reports its 1-based line number", () => {
    const readme = ["# Title", "", "```", "npm test            # 972 tests", "```"].join("\n");
    expect(findTestCountClaims(readme)).toEqual([{ line: 4, text: "# 972 tests", count: 972 }]);
  });

  it("finds 'N automated tests' inside a sentence", () => {
    const readme = "Intro\n- 972 automated tests pass, covering the Front desk rules.";
    expect(findTestCountClaims(readme)).toEqual([{ line: 2, text: "972 automated tests", count: 972 }]);
  });

  it("finds the Hungarian 'N automatikus teszt' inside parentheses", () => {
    const readme = "A\nB\nmegépítve és tesztelve (972 automatikus teszt), a mérés még hátravan.";
    expect(findTestCountClaims(readme)).toEqual([{ line: 3, text: "972 automatikus teszt", count: 972 }]);
  });

  it("finds every claim in line order and ignores other numbers near the word 'tests'", () => {
    expect(findTestCountClaims(README).map((claim) => claim.line)).toEqual([2, 4, 5]);
  });
});

describe("checkReadmeTestCount", () => {
  it("is ok when every claim equals the measured total of a passing run", () => {
    expect(checkReadmeTestCount(README, passingRun)).toEqual({ ok: true, measured: 972, claimCount: 3 });
  });

  it("reports each claim whose number differs from the measured total", () => {
    const stale = README.replace("- 972 automated", "- 967 automated");
    expect(checkReadmeTestCount(stale, passingRun)).toEqual({
      ok: false,
      problems: [{ kind: "mismatch", line: 4, text: "967 automated tests", claimed: 967, measured: 972 }],
    });
  });

  it("fails when the README has no claim at all, so a reworded README cannot pass silently", () => {
    expect(checkReadmeTestCount("# Booking agent\nRun the tests with npm test.", passingRun)).toEqual({
      ok: false,
      problems: [{ kind: "no-claims" }],
    });
  });

  it("fails when the measured run had failing tests, even if the claims match", () => {
    expect(checkReadmeTestCount(README, { numTotalTests: 972, numFailedTests: 2, success: false })).toEqual({
      ok: false,
      problems: [{ kind: "run-failed", failedTests: 2, success: false }],
    });
  });

  it("fails when the run reports success: false with no failed tests (e.g. a suite that did not load)", () => {
    expect(checkReadmeTestCount(README, { numTotalTests: 972, numFailedTests: 0, success: false })).toEqual({
      ok: false,
      problems: [{ kind: "run-failed", failedTests: 0, success: false }],
    });
  });
});

describe("parseVitestReport", () => {
  it("reads the total, the failed count and success from a Vitest JSON report", () => {
    const report = JSON.stringify({ numTotalTests: 980, numFailedTests: 1, success: false, numTotalTestSuites: 50, testResults: [] });
    expect(parseVitestReport(report)).toEqual({ numTotalTests: 980, numFailedTests: 1, success: false });
  });

  it("rejects text that is not JSON", () => {
    expect(() => parseVitestReport("not json")).toThrow(/not valid JSON/);
  });

  it("rejects a JSON value without the expected fields", () => {
    expect(() => parseVitestReport(JSON.stringify({ numTotalTests: "972" }))).toThrow(/numTotalTests/);
  });
});

describe("formatVerdict", () => {
  it("prints one OK line with the measured total and the number of claims", () => {
    expect(formatVerdict({ ok: true, measured: 985, claimCount: 3 })).toEqual(["README CHECK: OK (985 tests, 3 claims)"]);
  });

  it("prints FAILED and then one line per problem, with the README line, the claim and the measurement", () => {
    expect(
      formatVerdict({
        ok: false,
        problems: [
          { kind: "run-failed", failedTests: 2, success: false },
          { kind: "mismatch", line: 130, text: "971 automated tests", claimed: 971, measured: 985 },
          { kind: "no-claims" },
        ],
      }),
    ).toEqual([
      "README CHECK: FAILED",
      "  the measured run did not pass: 2 failed tests, success: false",
      '  README line 130 says "971 automated tests" (971), measured 985',
      "  no test-count claim found in the README; the claim patterns may have drifted",
    ]);
  });
});
