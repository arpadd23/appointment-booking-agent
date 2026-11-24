// The page's own files must never import a test file or a test helper: test helpers build fixture
// records and fixture Run reports whose numbers did not come from a real Run. If one were imported,
// the bundler could carry it into the build.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const webSrc = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const isTestOnly = (path: string) => /\.test\.ts$|test-support\.ts$/.test(path);

describe("The page's source", () => {
  it("imports no test file and no test helper", () => {
    const pageFiles = sourceFiles(webSrc).filter((path) => !isTestOnly(path));
    expect(pageFiles.length).toBeGreaterThan(10);

    const offending = pageFiles.flatMap((path) => {
      const imports = [...readFileSync(path, "utf8").matchAll(/from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)];
      return imports
        .map((match) => match[1] ?? match[2] ?? "")
        .filter((target) => /test-support|\.test(\.ts)?$|fixture/i.test(target))
        .map((target) => `${relative(webSrc, path)} imports ${target}`);
    });

    expect(offending).toEqual([]);
  });
});
