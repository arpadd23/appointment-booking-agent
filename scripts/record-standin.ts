// Plays every demo Scenario that has a script with the scripted stand-in model and the scripted
// Customer, and writes each record as JSON where the demo page loads it (web/records/).
//
// Run with `npm run records:standin`. The records are labelled truthfully as stand-in plays; the
// page shows a notice for them. Real records from a Run go into the same folder under other names.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { scriptedModel } from "../src/agent";
import { demoCompany } from "../src/demo-company";
import { demoScenarios, playScenario, scriptedCustomer } from "../src/scenarios";
import { demoScripts } from "../src/scenarios/scripts";
import { SCRIPTED_CUSTOMER_PLAYER, STAND_IN_AGENT_MODEL } from "../web/src/replay/record-labels";

const recordsFolder = new URL("../web/records/", import.meta.url);
const STAND_IN_SUFFIX = ".standin.json";

mkdirSync(recordsFolder, { recursive: true });
// Stand-in records of Scenarios that lost their script would otherwise linger.
for (const file of readdirSync(recordsFolder)) {
  if (file.endsWith(STAND_IN_SUFFIX)) rmSync(new URL(file, recordsFolder));
}

const failures: string[] = [];
let written = 0;
for (const scenario of demoScenarios) {
  const script = demoScripts[scenario.id];
  if (!script) {
    console.log(`skipped ${scenario.id}: no script`);
    continue;
  }
  try {
    const record = await playScenario({
      scenario,
      setup: demoCompany,
      agentModel: scriptedModel(script),
      customerPlayer: scriptedCustomer(scenario),
      labels: { agentModel: STAND_IN_AGENT_MODEL, customerPlayer: SCRIPTED_CUSTOMER_PLAYER },
    });
    const file = `${scenario.id}${STAND_IN_SUFFIX}`;
    writeFileSync(new URL(file, recordsFolder), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    written++;
    console.log(`wrote web/records/${file} (${record.trace.events.length} events, ${record.passed ? "passed" : "did not pass"})`);
  } catch (error) {
    failures.push(`${scenario.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log(`${written} records written.`);
if (failures.length > 0) {
  console.error(`${failures.length} Scenario(s) could not be played:`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exitCode = 1;
}
