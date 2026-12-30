// Build-time data for the page, as one virtual module, `virtual:demo-data`:
//
// - `scenarios` and `records`: a small index of every record in the records folder (title and
//   summary in both languages, tags, model, passed), so the page can list hundreds of records
//   without loading their Traces. The Hungarian title and summary come from the record; the English
//   ones from the Scenario library by the Scenario id, since a record keeps the Scenario as it was
//   played (records are never rewritten). A record whose Scenario is no longer in the library has
//   no English texts (`en: null`); the page then shows the Hungarian ones. The page groups them
//   itself (web/src/records.ts); this file imports nothing from the page.
// - `loaders`: one dynamic import per record file. Each record becomes its own small file in the
//   build and is fetched (same origin, relative path) only when a visitor opens it.
// - `translationLoaders`: the same for the English translation of a record, under the record's file
//   name, for the records that have one. Only the English page calls them.
// - `reports`: every `*.report.json` in the reports folder, parsed. Only that pattern: the runner's
//   ledgers and Markdown reports are not read.
// - `reviewBuild`: true only for a review build with artificial data (see vite.config.ts).
//
// Which folders are read is decided in vite.config.ts and nowhere else.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { demoScenarios, type ScenarioRecord, type ScenarioTexts } from "../src/scenarios";

const VIRTUAL_ID = "virtual:demo-data";
/** Rollup's convention: a leading NUL marks a virtual module so no other plugin tries to load it. */
const RESOLVED_ID = `${String.fromCharCode(0)}${VIRTUAL_ID}`;

export type DemoDataFolders = {
  readonly recordsDir: string;
  readonly reportsDir: string;
  /** The English translations, one file per record under the same name; undefined when the build has none. */
  readonly translationsDir?: string | undefined;
  readonly reviewBuild: boolean;
};

/** Enough of the shape to replay it; a file that is not a record is skipped with a warning, not fatal. */
function looksLikeRecord(value: unknown): value is ScenarioRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<ScenarioRecord>;
  return (
    typeof record.scenario?.id === "string" &&
    Array.isArray(record.scenario.tags) &&
    Array.isArray(record.scenario.outcomeChecks) &&
    Array.isArray(record.trace?.events) &&
    Array.isArray(record.startingAppointments) &&
    Array.isArray(record.outcomeChecks) &&
    Array.isArray(record.neverEvents) &&
    typeof record.passed === "boolean" &&
    typeof record.labels?.agentModel === "string"
  );
}

function jsonFiles(folder: string, suffix: string): string[] {
  return existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(suffix)).sort() : [];
}

/** A path an import can use on any platform: forward slashes. */
function importPath(path: string): string {
  return path.split(String.fromCharCode(92)).join("/");
}

export function demoData(folders: DemoDataFolders): Plugin {
  return {
    name: "demo-data",
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const english = new Map(demoScenarios.map((scenario) => [scenario.id, scenario.en]));
      const scenarios: Record<string, { hu: ScenarioTexts; en: ScenarioTexts | null; tags: readonly string[]; checks: readonly { kind: string }[] }> = {};
      const records: [file: string, scenarioId: string, agentModel: string, passed: boolean][] = [];
      const loaders: string[] = [];
      const translations = new Set(folders.translationsDir === undefined ? [] : jsonFiles(folders.translationsDir, ".json"));
      const translationLoaders: string[] = [];
      const loader = (file: string, path: string) => `  ${JSON.stringify(file)}: () => import(${JSON.stringify(importPath(path))}),`;
      for (const file of jsonFiles(folders.recordsDir, ".json")) {
        const path = join(folders.recordsDir, file);
        this.addWatchFile(path);
        const value: unknown = JSON.parse(readFileSync(path, "utf8"));
        if (!looksLikeRecord(value)) {
          this.warn(`Skipped ${file}: it is not a Scenario record.`);
          continue;
        }
        const { scenario } = value;
        const hungarian = { title: scenario.title, summary: scenario.summary };
        scenarios[scenario.id] ??= {
          hu: hungarian,
          en: english.get(scenario.id) ?? null,
          tags: scenario.tags,
          checks: scenario.outcomeChecks.map((check) => ({ kind: check.kind })),
        };
        records.push([file, scenario.id, value.labels.agentModel, value.passed]);
        loaders.push(loader(file, path));
        if (folders.translationsDir !== undefined && translations.has(file)) translationLoaders.push(loader(file, join(folders.translationsDir, file)));
      }
      const reports = jsonFiles(folders.reportsDir, ".report.json").map((file) => {
        const path = join(folders.reportsDir, file);
        this.addWatchFile(path);
        return JSON.parse(readFileSync(path, "utf8")) as unknown;
      });
      return [
        `export const reviewBuild = ${JSON.stringify(folders.reviewBuild)};`,
        `export const scenarios = ${JSON.stringify(scenarios)};`,
        `export const records = ${JSON.stringify(records)};`,
        `export const reports = ${JSON.stringify(reports)};`,
        `export const loaders = {`,
        ...loaders,
        `};`,
        `export const translationLoaders = {`,
        ...translationLoaders,
        `};`,
      ].join("\n");
    },
  };
}
