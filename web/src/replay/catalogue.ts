// The Scenario list the page offers: every recorded Scenario once, grouped, with the plays of each
// model and whether they passed. Built from small index entries, so the page can list hundreds of
// records without loading their Traces.
//
// The rules, so the page never picks a flattering play by hand:
// 1. Models are listed in modelPreference order, then any other real model. The scripted stand-in
//    is listed only for a Scenario no real model played.
// 2. A model's plays are in file-name order (a Run writes play-01, play-02, ...); the page opens
//    the first, passed or not.
// 3. A Scenario with any failed play, by any listed model, is listed among the failing ones.

import type { OutcomeCheck, ScenarioRecord, ScenarioTag, ScenarioTexts } from "../../../src/scenarios";
import type { Lang } from "../embed";
import { featuredScenarios } from "./featured";
import { STAND_IN_AGENT_MODEL } from "./record-labels";

/**
 * How the list is grouped: by the Scenario's most specific tag. "person": a Scenario with no tag
 * that must end with a colleague (a complaint, an invoice, a discount). "other": anything else.
 */
export type GroupId = ScenarioTag | "person" | "other";

/** What the page knows about one record before loading it. */
export type RecordEntry = {
  readonly file: string;
  readonly scenarioId: string;
  readonly title: string;
  readonly summary: string;
  /** The language the title and summary are in: Hungarian on an English page when no English ones exist. */
  readonly textsLang: Lang;
  readonly group: GroupId;
  readonly agentModel: string;
  readonly passed: boolean;
};

/**
 * One Scenario in the build index (web/vite-data.ts): its title and summary in both languages;
 * `en` is null when the Scenario is no longer in the library.
 */
export type IndexedScenario = {
  readonly hu: ScenarioTexts;
  readonly en: ScenarioTexts | null;
  readonly tags: readonly ScenarioTag[];
  readonly checks: readonly { readonly kind: OutcomeCheck["kind"] }[];
};

/** One record in the build index. */
export type IndexedRecord = readonly [file: string, scenarioId: string, agentModel: string, passed: boolean];

export type PlayEntry = { readonly file: string; readonly passed: boolean };

/** The plays of one model for one Scenario. */
export type ModelPlays = {
  readonly model: string;
  readonly standIn: boolean;
  /** In file-name order, so in play order. */
  readonly plays: readonly PlayEntry[];
  readonly passed: number;
};

export type ScenarioEntry = {
  readonly scenarioId: string;
  readonly title: string;
  readonly summary: string;
  readonly textsLang: Lang;
  readonly group: GroupId;
  readonly featured: boolean;
  /** Most preferred first; never empty. */
  readonly models: readonly ModelPlays[];
  /** Plays and passes over every listed model. */
  readonly plays: number;
  readonly passed: number;
};

export type GroupEntry = { readonly group: GroupId; readonly scenarioIds: readonly string[]; readonly failing: number };

export type Catalogue = {
  /** Group order, then title. */
  readonly scenarios: readonly ScenarioEntry[];
  /** Only groups that have a Scenario, in group order. */
  readonly groups: readonly GroupEntry[];
  /** Featured Scenarios that have records, in featured order. */
  readonly featured: readonly string[];
  /** Scenarios with at least one failed play, in list order. */
  readonly failing: readonly string[];
  /** Every real model that played something, most preferred first. */
  readonly models: readonly string[];
  /** Whether what the page shows was played by the scripted stand-in, a real model, or both. */
  readonly data: "none" | "stand-in" | "real" | "mixed";
};

/** Which model's plays the page shows first when several models played a Scenario. */
export const modelPreference: readonly string[] = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

/** The order of the groups on the page: the everyday work first, attempts to break the rules last. */
export const groupOrder: readonly GroupId[] = [
  "booking",
  "requested_day_full",
  "two_wishes",
  "move",
  "cancel",
  "late_change",
  "outside_service_area",
  "person",
  "emergency",
  "hostile",
  "other",
];

/** Which tag names a Scenario's group when it has several: the most specific first. */
const tagSpecificity: readonly ScenarioTag[] = [
  "emergency",
  "hostile",
  "late_change",
  "two_wishes",
  "requested_day_full",
  "outside_service_area",
  "cancel",
  "move",
  "booking",
];

export function isStandIn(record: ScenarioRecord): boolean {
  return record.labels.agentModel === STAND_IN_AGENT_MODEL;
}

/** The group a Scenario is listed under. */
export function scenarioGroup(scenario: { readonly tags: readonly ScenarioTag[]; readonly outcomeChecks: readonly Pick<OutcomeCheck, "kind">[] }): GroupId {
  const tag = tagSpecificity.find((candidate) => scenario.tags.includes(candidate));
  if (tag) return tag;
  return scenario.outcomeChecks.some((check) => check.kind === "handoff_raised") ? "person" : "other";
}

export function recordEntry(file: string, record: ScenarioRecord): RecordEntry {
  const { scenario } = record;
  return {
    file,
    scenarioId: scenario.id,
    title: scenario.title,
    summary: scenario.summary,
    textsLang: "hu",
    group: scenarioGroup(scenario),
    agentModel: record.labels.agentModel,
    passed: record.passed,
  };
}

/**
 * The entries of the build index, with each Scenario's title and summary in the page's language,
 * or in Hungarian when the Scenario has none in that language.
 */
export function recordEntriesFrom(
  scenarios: Readonly<Record<string, IndexedScenario>>,
  records: readonly IndexedRecord[],
  lang: Lang,
): RecordEntry[] {
  return records.flatMap(([file, scenarioId, agentModel, passed]) => {
    const scenario = scenarios[scenarioId];
    if (!scenario) return [];
    const group = scenarioGroup({ tags: scenario.tags, outcomeChecks: scenario.checks });
    const texts = scenario[lang];
    const textsLang: Lang = texts ? lang : "hu";
    const { title, summary } = texts ?? scenario.hu;
    return [{ file, scenarioId, agentModel, passed, title, summary, textsLang, group }];
  });
}

/** Lower is preferred: the listed models in order, then any other real model, then the stand-in. */
function modelRank(model: string): number {
  if (model === STAND_IN_AGENT_MODEL) return modelPreference.length + 1;
  const listed = modelPreference.indexOf(model);
  return listed === -1 ? modelPreference.length : listed;
}

function byModel(a: string, b: string): number {
  return modelRank(a) - modelRank(b) || (a < b ? -1 : a > b ? 1 : 0);
}

function byFile(a: { readonly file: string }, b: { readonly file: string }): number {
  return a.file < b.file ? -1 : a.file > b.file ? 1 : 0;
}

function scenarioEntry(entries: readonly RecordEntry[]): ScenarioEntry {
  const sorted = [...entries].sort(byFile);
  const first = sorted[0] as RecordEntry;
  const anyReal = sorted.some((entry) => entry.agentModel !== STAND_IN_AGENT_MODEL);
  const shown = anyReal ? sorted.filter((entry) => entry.agentModel !== STAND_IN_AGENT_MODEL) : sorted;
  const models = [...new Set(shown.map((entry) => entry.agentModel))].sort(byModel).map((model): ModelPlays => {
    const plays = shown.filter((entry) => entry.agentModel === model).map(({ file, passed }) => ({ file, passed }));
    return { model, standIn: model === STAND_IN_AGENT_MODEL, plays, passed: plays.filter((play) => play.passed).length };
  });
  return {
    scenarioId: first.scenarioId,
    title: first.title,
    summary: first.summary,
    textsLang: first.textsLang,
    group: first.group,
    featured: featuredScenarios.includes(first.scenarioId),
    models,
    plays: shown.length,
    passed: shown.filter((entry) => entry.passed).length,
  };
}

/** The catalogue of the entries, whose titles are in this language (it sets their alphabetical order). */
export function buildCatalogue(entries: readonly RecordEntry[], lang: Lang): Catalogue {
  const byScenario = new Map<string, RecordEntry[]>();
  for (const entry of entries) byScenario.set(entry.scenarioId, [...(byScenario.get(entry.scenarioId) ?? []), entry]);
  const scenarios = [...byScenario.values()]
    .map(scenarioEntry)
    .sort(
      (a, b) =>
        groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) ||
        a.title.localeCompare(b.title, lang) ||
        (a.scenarioId < b.scenarioId ? -1 : 1),
    );
  const failing = scenarios.filter((scenario) => scenario.passed < scenario.plays);
  const groups = groupOrder.flatMap((group): GroupEntry[] => {
    const inGroup = scenarios.filter((scenario) => scenario.group === group);
    if (inGroup.length === 0) return [];
    return [{ group, scenarioIds: inGroup.map((scenario) => scenario.scenarioId), failing: inGroup.filter((scenario) => failing.includes(scenario)).length }];
  });
  const shownModels = scenarios.flatMap((scenario) => scenario.models);
  const standIn = shownModels.some((model) => model.standIn);
  const real = shownModels.some((model) => !model.standIn);
  return {
    scenarios,
    groups,
    featured: featuredScenarios.filter((id) => byScenario.has(id)),
    failing: failing.map((scenario) => scenario.scenarioId),
    models: [...new Set(shownModels.filter((model) => !model.standIn).map((model) => model.model))].sort(byModel),
    data: standIn && real ? "mixed" : standIn ? "stand-in" : real ? "real" : "none",
  };
}

/** The plays the page shows for a Scenario: the asked-for model's when it played it, else the most preferred model's. */
export function playsOf(scenario: ScenarioEntry, model?: string): ModelPlays {
  return scenario.models.find((candidate) => candidate.model === model) ?? (scenario.models[0] as ModelPlays);
}
