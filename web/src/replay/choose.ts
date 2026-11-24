// Which record the page shows for each Scenario, when several plays were recorded.
//
// The rule, so the page never picks a flattering play by hand:
// 1. The model comes first: the models in modelPreference in that order, then any other real
//    model, then the scripted stand-in.
// 2. Within that model, the first record by file name wins (a Run writes its plays in order, so
//    this is the first play), whether it passed or not.
// 3. Plays and passes are counted over the records with the same model label as the chosen one.

import type { ScenarioRecord, ScenarioTag } from "../../../src/scenarios";
import { hu } from "../strings";
import { STAND_IN_AGENT_MODEL } from "./record-labels";

/** A record as the page loaded it, with the name of its file. */
export type LoadedRecord = { readonly file: string; readonly record: ScenarioRecord };

export type ScenarioChoice = {
  readonly scenarioId: string;
  readonly title: string;
  readonly summary: string;
  /** The Scenario's first tag, which groups the list; "other" when it has none the page knows. */
  readonly group: ScenarioTag | "other";
  readonly file: string;
  readonly record: ScenarioRecord;
  /** Plays recorded with the chosen record's model, and how many of them passed. */
  readonly plays: number;
  readonly passedPlays: number;
};

const groupOrder = Object.keys(hu.tagGroups) as ScenarioTag[];

/** Which model's record the page shows when several models played a Scenario, most preferred first. */
export const modelPreference: readonly string[] = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

/** Lower is preferred: the listed models in order, then any other real model, then the stand-in. */
function modelRank(record: ScenarioRecord): number {
  if (isStandIn(record)) return modelPreference.length + 1;
  const listed = modelPreference.indexOf(record.labels.agentModel);
  return listed === -1 ? modelPreference.length : listed;
}

export function isStandIn(record: ScenarioRecord): boolean {
  return record.labels.agentModel === STAND_IN_AGENT_MODEL;
}

function byFileName(a: LoadedRecord, b: LoadedRecord): number {
  return a.file < b.file ? -1 : a.file > b.file ? 1 : 0;
}

function groupOf(record: ScenarioRecord): ScenarioTag | "other" {
  const first = record.scenario.tags[0];
  return first !== undefined && groupOrder.includes(first) ? first : "other";
}

function groupRank(group: ScenarioTag | "other"): number {
  return group === "other" ? groupOrder.length : groupOrder.indexOf(group);
}

export function chooseRecords(loaded: readonly LoadedRecord[]): ScenarioChoice[] {
  const byScenario = new Map<string, LoadedRecord[]>();
  for (const entry of [...loaded].sort(byFileName)) {
    const plays = byScenario.get(entry.record.scenario.id) ?? [];
    plays.push(entry);
    byScenario.set(entry.record.scenario.id, plays);
  }
  const choices = [...byScenario.values()].map((plays): ScenarioChoice => {
    // The plays are in file-name order, so the first with the best model rank is that model's first play.
    const best = Math.min(...plays.map((entry) => modelRank(entry.record)));
    const chosen = plays.find((entry) => modelRank(entry.record) === best) as LoadedRecord;
    const sameModel = plays.filter((entry) => entry.record.labels.agentModel === chosen.record.labels.agentModel);
    const { scenario } = chosen.record;
    return {
      scenarioId: scenario.id,
      title: scenario.title,
      summary: scenario.summary,
      group: groupOf(chosen.record),
      file: chosen.file,
      record: chosen.record,
      plays: sameModel.length,
      passedPlays: sameModel.filter((entry) => entry.record.passed).length,
    };
  });
  return choices.sort(
    (a, b) => groupRank(a.group) - groupRank(b.group) || a.title.localeCompare(b.title, hu.lang) || byFileName(a, b),
  );
}
