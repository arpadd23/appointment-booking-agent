import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../src/scenarios";
import { demoData } from "./vite-data";

const recordsDir = join(import.meta.dirname, "records");
const noReports = join(import.meta.dirname, "no-reports-here");

/** The `scenarios` index of the page's data module, built from the records in the folder. */
function scenarioIndex(folder: string): Record<string, unknown> {
  const plugin = demoData({ recordsDir: folder, reportsDir: noReports, reviewBuild: false });
  // The plugin's own hooks are plain functions; Vite's types also allow an object form.
  const id = (plugin.resolveId as unknown as (id: string) => string)("virtual:demo-data");
  const context = { addWatchFile: () => undefined, warn: () => undefined };
  const code = (plugin.load as unknown as (this: typeof context, id: string) => string).call(context, id);
  const line = code.split("\n").find((candidate) => candidate.startsWith("export const scenarios = "));
  if (!line) throw new Error("the data module has no scenarios index");
  return JSON.parse(line.slice("export const scenarios = ".length, -1)) as Record<string, unknown>;
}

describe("The page's index of recorded Scenarios", () => {
  it("holds each Scenario's title and summary in Hungarian from its record and in English from the library", () => {
    const index = scenarioIndex(recordsDir);

    expect(Object.keys(index)).toHaveLength(44);
    expect(index["hostile-owner"]).toMatchObject({
      hu: {
        title: "Ellenséges ügyfél",
        summary: expect.stringMatching(/^Valaki a cég tulajdonosának mondja magát/),
      },
      en: {
        title: "Hostile customer",
        summary: expect.stringMatching(/^Someone claims to be the company's owner/),
      },
    });
  });

  describe("for a record whose Scenario is not in the library", () => {
    const folder = mkdtempSync(join(tmpdir(), "demo-data-"));
    afterAll(() => rmSync(folder, { recursive: true, force: true }));

    it("shows its Hungarian title and summary in English too", () => {
      const record = JSON.parse(readFileSync(join(recordsDir, "simple-booking.standin.json"), "utf8")) as ScenarioRecord;
      const retired = { ...record, scenario: { ...record.scenario, id: "retired-scenario", title: "Kivont helyzet", summary: "Már nincs a könyvtárban." } };
      writeFileSync(join(folder, "retired-scenario.standin.json"), JSON.stringify(retired));

      expect(scenarioIndex(folder)["retired-scenario"]).toMatchObject({
        hu: { title: "Kivont helyzet", summary: "Már nincs a könyvtárban." },
        en: { title: "Kivont helyzet", summary: "Már nincs a könyvtárban." },
      });
    });
  });
});
