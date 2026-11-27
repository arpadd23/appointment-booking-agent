// Checks that the README's test-count claims equal the measured number of tests.
//
// Run with `npm run check:readme`. By default it runs the whole Vitest suite with the JSON reporter
// into a temporary file and checks README.md in the repository root.
//   --readme <path>   check another README file instead
//   --results <path>  use an existing Vitest JSON report instead of running the tests
// Exit code 0 on OK, 1 on FAILED or on any error.

import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkReadmeTestCount, formatVerdict, parseVitestReport, type MeasuredRun } from "./readme-test-count";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));

function toForwardSlashes(path: string): string {
  return path.split(sep).join("/");
}

function readFile(path: string, what: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`cannot read the ${what} at ${toForwardSlashes(path)}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function measureByRunningVitest(): MeasuredRun {
  const reportFile = toForwardSlashes(join(tmpdir(), `readme-check-${process.pid}-${Date.now()}.json`));
  try {
    // On Windows npx is a .cmd file, which only a shell can start.
    const run = spawnSync(`npx vitest run --reporter=json "--outputFile=${reportFile}"`, {
      cwd: repoRoot,
      shell: true,
      stdio: ["ignore", "ignore", "inherit"],
    });
    if (run.error) throw new Error(`could not start Vitest: ${run.error.message}`);
    // A failing run still writes its report; the check reports the failure itself.
    return parseVitestReport(readFile(reportFile, "Vitest report"));
  } finally {
    rmSync(reportFile, { force: true });
  }
}

try {
  const { values } = parseArgs({ options: { readme: { type: "string" }, results: { type: "string" } } });
  const readmePath = values.readme ?? join(repoRoot, "README.md");
  const readme = readFile(readmePath, "README");
  const run = values.results === undefined ? measureByRunningVitest() : parseVitestReport(readFile(values.results, "Vitest report"));
  const check = checkReadmeTestCount(readme, run);
  for (const line of formatVerdict(check)) console.log(line);
  process.exitCode = check.ok ? 0 : 1;
} catch (error) {
  console.log("README CHECK: FAILED");
  console.log(`  error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
