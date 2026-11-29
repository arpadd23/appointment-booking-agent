// Scans the whole git history for email addresses, user-folder paths and key patterns.
//
// Run with `npm run check:history`. By default it checks the repository this script belongs to.
//   --repo <path>   check another repository instead
// Prints one line per finding (keys masked) and PASSED or FAILED on its own last line.
// Exit code 0 on PASSED, 1 on FAILED or on any error.

import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkHistory, formatHistoryReport, historyPassed } from "./history-check";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));

try {
  const { values } = parseArgs({ options: { repo: { type: "string" } } });
  const check = checkHistory(values.repo ?? repoRoot);
  for (const line of formatHistoryReport(check)) console.log(line);
  process.exitCode = historyPassed(check) ? 0 : 1;
} catch (error) {
  console.log(`  error: ${error instanceof Error ? error.message : String(error)}`);
  console.log("FAILED");
  process.exitCode = 1;
}
