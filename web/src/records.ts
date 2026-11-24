// The data the page shows, from the build (web/vite-data.ts): the index of every record, a loader
// per record (each record is fetched only when a visitor opens it), and the Run reports.

import type { ScenarioRecord } from "../../src/scenarios";
import { scenarioGroup, type RecordEntry } from "./replay";
import { loaders, records, reports, reviewBuild, scenarios } from "virtual:demo-data";

export function recordEntries(): RecordEntry[] {
  return records.flatMap(([file, scenarioId, agentModel, passed]) => {
    const scenario = scenarios[scenarioId];
    if (!scenario) return [];
    const group = scenarioGroup({ tags: scenario.tags, outcomeChecks: scenario.checks });
    return [{ file, scenarioId, agentModel, passed, title: scenario.title, summary: scenario.summary, group }];
  });
}

export async function loadRecord(file: string): Promise<ScenarioRecord> {
  const load = loaders[file];
  if (!load) throw new Error(`No record named ${file}.`);
  return (await load()).default;
}

export function reportFiles(): readonly unknown[] {
  return reports;
}

/** True only in a review build with artificial data; never in the page that is published. */
export const isReviewBuild: boolean = reviewBuild;
