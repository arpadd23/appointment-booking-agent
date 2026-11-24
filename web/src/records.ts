// The records the page replays: every JSON file in web/records/, bundled at build time, so the
// built page makes no request for data. Real records from a Run go into the same folder.

import type { ScenarioRecord } from "../../src/scenarios";
import type { LoadedRecord } from "./replay";

const files = import.meta.glob<unknown>("../records/*.json", { eager: true, import: "default" });

/** Enough of the shape to replay it; a file that is not a record is skipped, not fatal. */
function looksLikeRecord(value: unknown): value is ScenarioRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<ScenarioRecord>;
  return (
    typeof record.scenario?.id === "string" &&
    Array.isArray(record.trace?.events) &&
    Array.isArray(record.startingAppointments) &&
    Array.isArray(record.outcomeChecks) &&
    Array.isArray(record.neverEvents) &&
    typeof record.labels?.agentModel === "string"
  );
}

export function loadedRecords(): LoadedRecord[] {
  return Object.entries(files).flatMap(([path, value]) => {
    const file = path.slice(path.lastIndexOf("/") + 1);
    if (!looksLikeRecord(value)) {
      console.warn(`Skipped ${file}: it is not a Scenario record.`);
      return [];
    }
    return [{ file, record: value }];
  });
}
