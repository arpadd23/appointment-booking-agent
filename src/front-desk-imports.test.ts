// Guards rule 3 of CODING_STANDARDS.md: code outside the Front desk imports it only through
// its public interface, src/front-desk/index.ts. The one exception is the test-only
// src/front-desk/test-support.ts. Every source tree that can import the Front desk is
// scanned; test files are left out, as the rule is about the code that ships.

import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = new URL("../", import.meta.url);

const sourceTrees = ["src", "runner", "mcp", "scripts", "web"];
// Dependencies and build output are skipped wherever they are; recorded output only where it lives today.
const skippedFolderNames = new Set(["node_modules", "dist"]);
const skippedOutputFolders = new Set(["web/records", "web/screenshots", "web/video"]);
const sourceFile = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const testFile = /\.test\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

const frontDesk = "src/front-desk";
const allowedEntries = new Set(["", "index", "test-support"]);

const importSpecifiers: readonly RegExp[] = [
  /\bfrom\s*["']([^"']+)["']/g, // import ... from, import type ... from, export ... from
  /\bimport\s*["']([^"']+)["']/g, // side-effect import
  /\bimport\s*\(\s*["']([^"']+)["']/g, // dynamic import()
];

/** The import specifiers in `source` (a file at repo-relative `file`) that reach past the Front desk's public interface. */
function frontDeskBreaches(file: string, source: string): string[] {
  const breaches: string[] = [];
  for (const pattern of importSpecifiers) {
    for (const [, specifier] of source.matchAll(pattern)) {
      if (specifier !== undefined && reachesInsideFrontDesk(file, specifier)) breaches.push(specifier);
    }
  }
  return breaches;
}

function reachesInsideFrontDesk(file: string, specifier: string): boolean {
  if (!specifier.startsWith(".")) return false;
  const target = posix.join(posix.dirname(file), specifier);
  if (target !== frontDesk && !target.startsWith(`${frontDesk}/`)) return false;
  const entry = target.slice(frontDesk.length + 1).replace(sourceFile, "");
  return !allowedEntries.has(entry);
}

function isSkipped(folder: string): boolean {
  return skippedFolderNames.has(posix.basename(folder)) || skippedOutputFolders.has(folder);
}

function filesUnder(folder: string): string[] {
  return readdirSync(new URL(`${folder}/`, repoRoot), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return isSkipped(path) ? [] : filesUnder(path);
    return [path];
  });
}

function scannedFiles(): string[] {
  return sourceTrees
    .flatMap(filesUnder)
    .filter((file) => sourceFile.test(file) && !testFile.test(file) && !file.startsWith(`${frontDesk}/`));
}

describe("Front desk imports (rule 3)", () => {
  it("scans the non-test files of every source tree outside the Front desk", () => {
    expect(scannedFiles()).toEqual(
      expect.arrayContaining([
        "src/shared/calendar.ts",
        "src/agent/test-support.ts",
        "runner/cli.ts",
        "mcp/server.ts",
        "mcp/start.mjs",
        "scripts/record-standin.ts",
        "web/src/strings.ts",
        "web/vite-data.ts",
      ]),
    );
  });

  it("skips only dependency, build and recorded-output folders", () => {
    expect(["node_modules", "web/node_modules", "web/dist", "web/records", "web/screenshots", "web/video"].filter(isSkipped)).toHaveLength(6);
    expect(["src/video", "src/records", "web/src/screenshots", "runner/records"].filter(isSkipped)).toEqual([]);
  });

  it("has no file outside the Front desk that imports past its public interface", () => {
    const violations = scannedFiles().flatMap((file) =>
      frontDeskBreaches(file, readFileSync(new URL(file, repoRoot), "utf8")).map(
        (specifier) => `${file} imports "${specifier}"`,
      ),
    );

    expect(violations).toEqual([]);
  });

  it("would notice an import of a Front desk internal in any form", () => {
    expect(frontDeskBreaches("src/shared/calendar.ts", `import type { Weekday } from "../front-desk/types";`)).toEqual([
      "../front-desk/types",
    ]);
    expect(frontDeskBreaches("runner/cli.ts", `import { createFrontDesk } from "../src/front-desk/front-desk.js";`)).toEqual([
      "../src/front-desk/front-desk.js",
    ]);
    expect(frontDeskBreaches("src/demo-company.ts", `export { addDays } from "./front-desk/calendar";`)).toEqual([
      "./front-desk/calendar",
    ]);
    expect(frontDeskBreaches("mcp/main.ts", `import "../src/front-desk/types";`)).toEqual(["../src/front-desk/types"]);
    expect(frontDeskBreaches("web/src/strings.ts", `const m = await import("../../src/front-desk/types");`)).toEqual([
      "../../src/front-desk/types",
    ]);
    expect(
      frontDeskBreaches("src/agent/tools.ts", `import {\n  type Clock,\n  type FrontDesk,\n} from "../front-desk/types";`),
    ).toEqual(["../front-desk/types"]);
  });

  it("lets the public interface and the test-support module through", () => {
    const allowed = [
      `import { createFrontDesk } from "../front-desk";`,
      `import type { Clock } from "../front-desk/index";`,
      `import type { Clock } from "../front-desk/index.ts";`,
      `import { kata } from "../front-desk/test-support";`,
      `import { kata } from "../front-desk/test-support.js";`,
      `import { describe } from "vitest";`,
      `import { addDays } from "../shared/calendar";`,
    ];

    expect(allowed.flatMap((source) => frontDeskBreaches("src/agent/tools.ts", source))).toEqual([]);
    expect(frontDeskBreaches("src/agent/x.ts", `import { y } from "../front-desk-extras/types";`)).toEqual([]);
  });
});
