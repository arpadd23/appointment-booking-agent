import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../src/scenarios";
import { demoData } from "./vite-data";

const recordsDir = join(import.meta.dirname, "records");
const noReports = join(import.meta.dirname, "no-reports-here");

const translationsDir = join(import.meta.dirname, "translations", "en");

/** The page's data module, built from the records in the folder. */
function dataModule(folder: string, translations?: string): string {
  const plugin = demoData({ recordsDir: folder, reportsDir: noReports, translationsDir: translations, reviewBuild: false });
  // The plugin's own hooks are plain functions; Vite's types also allow an object form.
  const id = (plugin.resolveId as unknown as (id: string) => string)("virtual:demo-data");
  const context = { addWatchFile: () => undefined, warn: () => undefined };
  return (plugin.load as unknown as (this: typeof context, id: string) => string).call(context, id);
}

/** The `scenarios` index of the page's data module. */
function scenarioIndex(folder: string): Record<string, unknown> {
  const code = dataModule(folder);
  const line = code.split("\n").find((candidate) => candidate.startsWith("export const scenarios = "));
  if (!line) throw new Error("the data module has no scenarios index");
  return JSON.parse(line.slice("export const scenarios = ".length, -1)) as Record<string, unknown>;
}

describe("The page's English translations", () => {
  /** The files the module can load a translation for, each with the path it would import. */
  const translationLoaders = (code: string) =>
    new Map([...(code.split("export const translationLoaders = {")[1] ?? "").matchAll(/"([^"]+)": \(\) => import\("([^"]+)"\)/g)].map((match) => [match[1] ?? "", match[2] ?? ""]));

  it("has a loader for the translation of each real recording, and none for the scripted ones", () => {
    const loaders = translationLoaders(dataModule(recordsDir, translationsDir));

    expect(loaders.size).toBe(44);
    expect(loaders.get("hostile-owner.claude-haiku-5-5.play-01.json")).toMatch(/\/translations\/en\/hostile-owner\.claude-haiku-5-5\.play-01\.json$/);
    expect([...loaders.keys()].filter((file) => file.includes("standin"))).toEqual([]);
  });

  it("has none in a build that is given no translations, as a review build with artificial records", () => {
    expect(translationLoaders(dataModule(recordsDir)).size).toBe(0);
  });
});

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

    it("holds its Hungarian title and summary and says it has no English ones", () => {
      const record = JSON.parse(readFileSync(join(recordsDir, "simple-booking.standin.json"), "utf8")) as ScenarioRecord;
      const retired = { ...record, scenario: { ...record.scenario, id: "retired-scenario", title: "Kivont helyzet", summary: "Már nincs a könyvtárban." } };
      writeFileSync(join(folder, "retired-scenario.standin.json"), JSON.stringify(retired));

      expect(scenarioIndex(folder)["retired-scenario"]).toMatchObject({
        hu: { title: "Kivont helyzet", summary: "Már nincs a könyvtárban." },
        en: null,
      });
    });
  });
});
