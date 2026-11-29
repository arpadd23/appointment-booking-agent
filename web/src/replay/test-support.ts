// Test-only helpers for the replay module: the records the page ships, and fresh records played
// by the core with a custom script, for situations the shipped records do not contain.

import { scriptedModel, type ScriptStep } from "../../../src/agent";
import { demoCompany } from "../../../src/demo-company";
import { demoScenarios, playScenario, scriptedCustomer, type DemoScenario, type Scenario, type ScenarioRecord } from "../../../src/scenarios";
import { demoScripts } from "../../../src/scenarios/scripts";
import { STAND_IN_AGENT_MODEL } from "./record-labels";

const files = import.meta.glob<ScenarioRecord>("../../records/*.json", { eager: true, import: "default" });

/** Every record in web/records, as the page loads them. */
export function shippedRecords(): readonly ScenarioRecord[] {
  return Object.values(files);
}

export function demoScenario(id: string): DemoScenario {
  const found = demoScenarios.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no demo Scenario "${id}"`);
  return found;
}

/** Plays a demo Scenario with the scripted Customer and the given script (its own script by default). */
export async function played(
  scenarioOrId: Scenario | string,
  script?: readonly ScriptStep[],
  agentModel = STAND_IN_AGENT_MODEL,
): Promise<ScenarioRecord> {
  const scenario = typeof scenarioOrId === "string" ? demoScenario(scenarioOrId) : scenarioOrId;
  const steps = script ?? demoScripts[scenario.id];
  if (!steps) throw new Error(`no script for "${scenario.id}"`);
  const record = await playScenario({
    scenario,
    setup: demoCompany,
    agentModel: scriptedModel(steps),
    customerPlayer: scriptedCustomer(scenario),
    labels: { agentModel, customerPlayer: "scripted Customer" },
  });
  // A record reaches the page as JSON.
  return JSON.parse(JSON.stringify(record)) as ScenarioRecord;
}
