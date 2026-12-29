// The data the page shows, from the build (web/vite-data.ts): the index of every record, a loader
// per record (each record is fetched only when a visitor opens it), a loader per English translation
// of a record, and the Run reports.

import type { ScenarioRecord } from "../../src/scenarios";
import type { Lang } from "./embed";
import { recordEntriesFrom, type RecordEntry } from "./replay";
import type { RecordTranslation } from "./translation";
import { loaders, records, reports, reviewBuild, scenarios, translationLoaders } from "virtual:demo-data";

/** Every record of the index, with its Scenario's title and summary in the page's language. */
export function recordEntries(lang: Lang): RecordEntry[] {
  return recordEntriesFrom(scenarios, records, lang);
}

export async function loadRecord(file: string): Promise<ScenarioRecord> {
  const load = loaders[file];
  if (!load) throw new Error(`No record named ${file}.`);
  return (await load()).default;
}

/** Whether a record has an English translation; known without fetching it. */
export function hasTranslation(file: string): boolean {
  return Object.hasOwn(translationLoaders, file);
}

export async function loadTranslation(file: string): Promise<RecordTranslation> {
  const load = translationLoaders[file];
  if (!load) throw new Error(`No translation of ${file}.`);
  return (await load()).default;
}

export function reportFiles(): readonly unknown[] {
  return reports;
}

/** True only in a review build with artificial data; never in the page that is published. */
export const isReviewBuild: boolean = reviewBuild;
